// Voice chat, as one object the panel can ask questions of.
//
// Four switches decide whether a sound is made, and they are deliberately not the same switch:
//
//   · **the host's global switch** ({@link setAllowed}) — a room that has to be quiet is quiet,
//     whatever anybody has chosen for themselves. It stops capture *and* playback, so turning it
//     off does not leave four people talking into a void;
//   · **the host's mute of one person** ({@link setHostMuted}) — nobody hears them, and their own
//     microphone is closed while it lasts;
//   · **your own microphone** ({@link setMic}) — off until you ask for it, every session. A game
//     that remembered "on" would eventually put somebody live in a room they did not expect;
//   · **each peer's mute** ({@link setPeerMuted}) — yours alone, about one person, and it does not
//     stop them being heard by anyone else.
//
// Nothing is retransmitted and nothing is buffered against loss: `send` is the unreliable lane and
// a lost 40 ms of speech is a lost 40 ms of speech. See voice/playback.ts for why catching up is
// worse than the gap.
//
// Everything here is independent of *how* audio is captured and coded — that is the
// {@link VoiceBackend}, and swapping it (a Steam-native one, say) changes nothing in this file.

import type { VoiceTransport } from '../types';
import type { VoiceBackend } from './backend';
import { WebCodecsVoiceBackend } from './webcodecs';
import { decodeVoicePacket, encodeVoicePacket, seqNewer } from './packet';
import { rms } from './capture';
import { VoicePlayback } from './playback';

/** Frames per datagram — see voice/packet.ts on why this is not one. */
const FRAMES_PER_PACKET = 2;

/** Why the microphone is not on, in a form the panel turns into a sentence. */
export type MicFault = 'unsupported' | 'denied' | 'nodevice' | 'failed';

export class VoiceChat {
	private readonly playback = new VoicePlayback();
	private readonly lastSeq = new Map<string, number>();
	private readonly backend: VoiceBackend;
	private readonly offPacket: () => void;

	private readonly incoming = new Map<string, boolean>();
	private direct: string | null = null;
	private team: readonly string[] = [];
	private _teamOnly = false;
	private openMic = false;

	mode: 'toggle' | 'hold' | 'activation' | 'disabled' = 'toggle';
	threshold = 3;
	private activeUntil = 0;
	private testing = false;
	get testActive() {
		return this.testing;
	}
	get audience() {
		return this.direct;
	}
	get input() {
		return this.backend.input;
	}
	get outputAvailable() {
		return typeof AudioContext !== 'undefined' && 'setSinkId' in AudioContext.prototype;
	}
	output = '';
	get selfId() {
		return this.transport.selfId;
	}
	async setOutput(id: string) {
		await this.playback.setOutput(id);
		this.output = id;
	}
	isPrivate(id: string) {
		return this.incoming.get(id) === true;
	}

	setInput(options: MediaTrackConstraints) {
		if (!this.input) return;
		const testing = this.testing;
		const resume = this.openMic && this.mode !== 'hold';
		void this.setMic(false);
		this.backend.input = options;
		if (testing) this.test(true);
		else if (resume) void this.setMic(true);
	}

	test(on: boolean) {
		void this.setMic(false);
		if (!on || !this.allowed || this.silenced || !this.supported || this.mode === 'disabled') return;
		this.testing = true;
		void this.captureMic(true);
	}

	get teamAvailable(): boolean {
		return this.team.length > 0;
	}

	get teamOnly(): boolean {
		return this._teamOnly;
	}

	setTeam(peers: readonly string[]): void {
		if (peers.length === this.team.length && peers.every((id) => this.team.includes(id))) return;
		this.team = peers;
		if (!peers.length) this._teamOnly = false;
		this.resetRoute();
		this.emit();
	}

	setTeamOnly(on: boolean): void {
		this._teamOnly = on && this.teamAvailable;
		this.resetRoute();
		this.emit();
	}

	talkTo(peer: string): boolean {
		if (
			this.testing ||
			this.mode === 'disabled' ||
			this.direct ||
			!this.supported ||
			!this._allowed ||
			this.silenced
		)
			return false;
		this.direct = peer;
		this.resetRoute();
		void this.captureMic(true);
		return true;
	}

	stopTalkingTo(peer: string): void {
		if (peer !== this.direct) return;
		this.direct = null;
		this.resetRoute();
		if (!this.openMic) void this.setMic(false);
	}

	private resetRoute(): void {
		this.pending = [];
		this.backend.resetCapture?.();
	}

	private pending: Uint8Array[] = [];
	private seq = 0;
	private _mic = false;
	private _allowed = true;
	private hostMuted: ReadonlySet<string> = new Set();
	private _fault: MicFault | null = null;
	private starting = false;
	/** Bumped by every stop, so a start that resolves after one can tell it was overtaken. */
	private micGeneration = 0;
	private readonly listeners = new Set<() => void>();

	constructor(
		private readonly transport: VoiceTransport,
		backend?: VoiceBackend,
		onAttention?: (from: string, code: number) => void
	) {
		this.backend = backend ?? new WebCodecsVoiceBackend();
		this.offPacket = transport.onPacket((from, data) => {
			if (data.length === 1) onAttention?.(from, data[0]!);
			else this.onPacket(from, data);
		});
	}

	/** True when this build can do voice at all. False leaves every control locked, with a reason. */
	get supported(): boolean {
		return this.backend.supported;
	}

	get micOn(): boolean {
		return this._mic;
	}

	/** Non-null when the last attempt to open the microphone failed. Cleared by a successful one. */
	get fault(): MicFault | null {
		return this._fault;
	}

	/** Your own input level, 0…1 — the badge's animation, and proof to you that it is working. */
	get level(): number {
		return this._mic ? this.backend.level : 0;
	}

	get allowed(): boolean {
		return this._allowed;
	}

	/** Somebody changed: mic state, a fault, a mute. Not called per audio frame. */
	onChange(cb: () => void): () => void {
		this.listeners.add(cb);
		return () => this.listeners.delete(cb);
	}

	private emit(): void {
		for (const cb of this.listeners) cb();
	}

	/**
	 * Turn the microphone on or off. The first `true` of the session is what raises the browser's
	 * permission prompt — see voice/capture.ts on why it is not asked for any earlier.
	 *
	 * Awaiting is optional: the panel does not, because the answer may be a dialog the player
	 * leaves open, and a UI frozen behind it is worse than a button that turns green late.
	 */
	setMic(on: boolean): Promise<void> {
		if (on && (this.mode === 'disabled' || this.testing)) return Promise.resolve();
		if (on && !this.supported) return Promise.resolve(this.fail('unsupported'));
		if (on && (!this._allowed || this.silenced)) return Promise.resolve();
		this.openMic = on;
		if (!on) {
			this.testing = false;
			this.direct = null;
		}
		return this.captureMic(on);
	}

	private async captureMic(on: boolean): Promise<void> {
		if (on === this._mic && !this.starting) return;
		if (!on) {
			this.micGeneration++; // overtakes a start still in flight — see below
			this._mic = false;
			this.backend.stopMic();
			this.pending = [];
			this.emit();
			return;
		}
		if (!this._allowed || this.silenced) return;
		// A second press while the permission prompt is still open: the first start is already on
		// its way. Starting another would open a second capture the stop path never sees.
		if (this.starting) return;

		this.starting = true;
		const mine = this.micGeneration;
		try {
			await this.backend.startMic((frame) => {
				if (mine === this.micGeneration) this.onEncoded(frame);
			});
			// Turned off (by the player, or by the host muting the room) while the start was in
			// flight. That stop already tore the capture down; claiming the mic is on would show a
			// live badge over a microphone nobody is reading.
			if (mine !== this.micGeneration) return;
			this._mic = true;
			this._fault = null;
		} catch (err) {
			if (mine === this.micGeneration) {
				this.openMic = false;
				this.testing = false;
				this.fail(faultOf(err));
			}
		} finally {
			this.starting = false;
			this.emit();
			if (mine !== this.micGeneration && (this.testing || this.openMic || this.direct))
				void this.captureMic(true);
		}
	}

	releaseHold(): void {
		this.openMic = false;
		if (!this.direct && !this.testing) void this.captureMic(false);
	}
	toggleMic(): void {
		void this.setMic(!this.openMic);
	}

	/**
	 * The host's global switch, as replicated. Turning it off closes the microphone as well as
	 * silencing everyone — the alternative is a player whose mic reads "on" and who is being heard
	 * by nobody, which is the one state a voice UI must never show.
	 */
	setAllowed(on: boolean): void {
		if (this._allowed === on) return;
		this._allowed = on;
		if (!on && (this._mic || this.starting)) void this.setMic(false);
		this.emit();
	}

	/** Who the host has silenced, as replicated. Every machine drops their packets, so it holds. */
	setHostMuted(ids: ReadonlySet<string>): void {
		if (ids.size === this.hostMuted.size && [...ids].every((id) => this.hostMuted.has(id))) return;
		this.hostMuted = new Set(ids);
		if (this.silenced && (this._mic || this.starting)) void this.setMic(false);
		this.emit();
	}

	/** The host has silenced this machine. */
	get silenced(): boolean {
		return this.hostMuted.has(this.transport.selfId);
	}

	setPeerMuted(id: string, muted: boolean): void {
		this.playback.setMuted(id, muted);
		this.emit();
	}

	isPeerMuted(id: string): boolean {
		return this.playback.isMuted(id);
	}

	togglePeerMuted(id: string): void {
		this.setPeerMuted(id, !this.isPeerMuted(id));
	}

	/**
	 * How loud a member of the room is right now, 0…1; this machine's own microphone for itself.
	 * Somebody muted only here still shows: that they are talking is worth knowing before unmuting.
	 */
	levelOf(id: string): number {
		if (id === this.transport.selfId) return this.level;
		return this._allowed && !this.hostMuted.has(id) ? this.playback.level(id) : 0;
	}

	/** Called when a peer leaves, so their decoder and scheduling cursor go with them. */
	forget(id: string): void {
		this.stopTalkingTo(id);
		this.backend.forget(id);
		this.incoming.delete(id);
		this.lastSeq.delete(id);
		this.playback.forget(id);
	}

	dispose(): void {
		this.offPacket();
		this.testing = false;
		this.micGeneration++;
		this.openMic = false;
		this.direct = null;
		this._mic = false;
		this.backend.dispose();
		this.playback.dispose();
		this.listeners.clear();
	}

	//capture side===================================================================

	private onEncoded(frame: Uint8Array): void {
		if ((!this.openMic && !this.direct) || !this._allowed || this.silenced) return;
		if (this.mode === 'activation' && !this.direct) {
			const now = performance.now();
			if (this.level * 100 >= this.threshold) this.activeUntil = now + 300;
			if (now >= this.activeUntil) {
				this.pending = [];
				return;
			}
		}
		this.pending.push(frame);
		if (this.pending.length < FRAMES_PER_PACKET) return;
		const packet = encodeVoicePacket(this.seq, this.pending, this.transport.maxBytes, this.direct !== null);
		this.pending = [];
		if (!packet) return;
		this.seq = (this.seq + 1) & 0xffff;
		if (this.direct) this.transport.send(this.direct, packet);
		else if (this.teamOnly) {
			for (const id of this.team) this.transport.send(id, packet);
		} else this.transport.send('all', packet);
	}

	//receive side===================================================================

	private onPacket(from: string, data: Uint8Array): void {
		if (!this._allowed || this.hostMuted.has(from) || from === this.transport.selfId) return;
		const packet = decodeVoicePacket(data);
		if (!packet || (this.teamOnly && !packet.direct && !this.team.includes(from))) return;
		// A packet older than one already played cannot be inserted into a decoded stream, and
		// there is nothing useful to do with it — see voice/packet.ts.
		const last = this.lastSeq.get(from);
		if (last !== undefined && !seqNewer(packet.seq, last)) return;
		this.incoming.set(from, !!packet.direct);
		this.lastSeq.set(from, packet.seq);

		for (const frame of packet.frames) {
			this.backend.decode(from, frame, (pcm, rate) => this.playback.push(from, pcm, rate, rms(pcm)));
		}
	}

	private fail(fault: MicFault): void {
		this._mic = false;
		this._fault = fault;
		this.emit();
	}
}

/** `getUserMedia`'s refusals, which are three different things to tell a player, not one. */
function faultOf(err: unknown): MicFault {
	const name = (err as { name?: string } | null)?.name ?? '';
	if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
	if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'nodevice';
	return 'failed';
}
