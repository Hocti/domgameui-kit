import { preferences } from './preferences';
// Read held input before UI dispatch so a short press can be distinguished from a hold.
// The default info hold controls the microphone. Games can opt into the same temporary
// roster gesture as Tab for info.

import { UIMaster, type DguPanel } from 'domgameui';
import { ControlWrap, UIInputMode } from 'controlwrap';
import type { RoomMember, RoomPanelOpts, RoomPort, Translate } from './types';
import { RoomPanel } from './RoomPanel';
import { LeavePanel } from './LeavePanel';
import { Toasts } from './Toasts';
import { Activity } from './Activity';
import { MicBadge } from './MicBadge';
import { RoomSounds } from './RoomSounds';
import { VoiceChat } from './voice/VoiceChat';

const INFO = 'info';
const DEFAULT_HOLD_FRAMES = 24;
const PANEL_HOLD_MS = 250;

type Pressing = { ui_pressing: readonly string[] };

/** The part of controlwrap's `InputGroup` that matters here. */
export type FrameInputs = { ui?: Pressing; system?: Pressing; player?: Readonly<Record<number, Pressing>> };

function isTyping(target: EventTarget | null): boolean {
	return target instanceof Element && !!target.closest('textarea, input:not([type=range], [type=checkbox])');
}

export class RoomPanelController {
	readonly voice: VoiceChat | null;
	private readonly port: RoomPort;
	private readonly t: Translate;
	private readonly holdFrames: number;
	private readonly offChange: () => void;

	private panelKeys = new Set<'tab' | 'info'>();
	private panelPress?: { timer: number; held: boolean };
	private readonly infoShowsPanel: boolean;
	private infoBlocked = false;
	private readonly tabKey: (() => boolean) | undefined;
	private readonly toasts = new Toasts();

	private panel: RoomPanel | undefined;
	private leaving: LeavePanel | undefined;
	/** The input mode to go back to when the last of this library's panels closes. */
	private modeBefore: UIInputMode | undefined;
	private badge: MicBadge | undefined;
	private heldFrames = 0;
	private holdFired = false;
	/** Who was here when the room last changed, by id; null outside a room. */
	private known: Map<string, string> | null = null;
	private readonly sendAttention?: (id: string) => void;
	private readonly sounds: RoomSounds;
	private readonly attentionAt = new Map<string, number>();
	private readonly activity: Activity;
	private readonly save: (() => void) | undefined;
	private readonly defaultMic: (() => boolean) | undefined;
	private nextHud = 0;
	private talking = false;
	private knownHost = '';

	constructor(opts: RoomPanelOpts) {
		this.port = opts.room;
		this.t = opts.t ?? ((s) => s);
		this.holdFrames = opts.holdFrames ?? DEFAULT_HOLD_FRAMES;
		this.sounds = new RoomSounds(opts.noticeVolume ?? (() => 0.8));
		this.activity = new Activity(this.port, this.t, opts.voice, (line) => this.say(line));
		this.defaultMic = opts.defaultMic;
		this.voice = opts.voice
			? new VoiceChat(opts.voice, opts.voiceBackend, (from, code) => {
					if (this.activity.receive(from, code)) this.sounds.play('attention');
				})
			: null;
		this.save = preferences(opts.voicePreferencesKey, this.voice, this.activity);
		window.addEventListener('blur', this.release);
		if (opts.voice?.sendAttention) {
			this.sendAttention = (id) => {
				const now = performance.now();
				if (!this.isOtherMember(id) || now < (this.attentionAt.get(id) ?? 0)) return;
				this.attentionAt.set(id, now + 3000);
				this.activity.rang(id);
				opts.voice?.sendAttention?.(id);
			};
		}
		this.tabKey = opts.tabKey;
		this.infoShowsPanel = opts.infoShowsPanel ?? false;
		window.addEventListener('blur', this.blurPanelPress);
		if (this.tabKey) {
			window.addEventListener('keydown', this.onKey);
			window.addEventListener('keyup', this.onKeyUp);
		}
		this.offChange = this.port.onChange(() => this.sync());
		this.sync();
	}

	get isOpen(): boolean {
		return !!this.panel?.isConnected;
	}

	/**
	 * Call once per rendered frame with what controlwrap read. Every controller's `info` counts, not
	 * only the main one's: during a match the system channel hears nobody else.
	 *
	 * Cheap by construction: everything below is a set membership test and an integer, except on
	 * the frames a gesture actually completes.
	 */
	frame(inputs: FrameInputs): void {
		this.keepMode();
		if (!this.port.inRoom()) {
			this.blurPanelPress();
			// Left the room — with the mic still open, if nothing did this. A microphone that
			// outlives the room it was for is the one failure of a voice feature nobody forgives.
			if (this.isOpen) void this.panel?.close();
			if (this.leaving) void this.leaving.close();
			if (this.known) this.sync();
			void this.voice?.setMic(false);
			this.showBadge(false);
			this.heldFrames = 0;
			this.holdFired = this.talking = false;
			return;
		}
		// Some transports only announce remote joins. Sample the initial local roster as well.
		if (!this.known) this.sync();
		this.showBadge(!!this.voice && this.port.powers().voice);
		this.badge?.update(!!this.voice?.micOn, this.voice?.level ?? 0);
		this.updateHud();
		this.panel?.frame(inputs.ui?.ui_pressing.includes('confirm') ?? false);

		const held = [inputs.system, ...Object.values(inputs.player ?? {})].some((ip) =>
			ip?.ui_pressing.includes(INFO)
		);
		if (this.infoShowsPanel) {
			if (!held) {
				this.infoBlocked = false;
				this.endPanelPress('info');
			} else if (!this.infoBlocked) this.beginPanelPress('info');
			return;
		}
		if (held) {
			this.heldFrames++;
			if (this.heldFrames >= this.holdFrames && !this.holdFired && this.voice) {
				this.holdFired = true;
				if (this.voice.mode === 'hold') {
					this.talking = true;
					void this.voice.setMic(true);
				} else this.voice.toggleMic();
			}
			return;
		}
		// Released. A press that never became a hold — or one whose hold had nothing to do,
		// because this game has no voice — is a tap, and a tap is the panel.
		if (this.heldFrames > 0 && !this.holdFired) this.toggle();
		this.release();
	}

	private release = () => {
		if (this.talking && this.voice?.mode === 'hold') this.voice.releaseHold();
		this.talking = false;
		this.heldFrames = 0;
		this.holdFired = false;
	};

	private updateHud() {
		const v = this.voice;
		const badge = this.badge;
		if (!badge || !v || performance.now() < this.nextHud) return;
		this.nextHud = performance.now() + 80;
		const t = this.t;
		const peers = this.known;
		const lines: string[] = [];
		for (const [id, name] of peers ?? []) {
			if (id === this.port.selfId() || v.isPeerMuted(id) || v.levelOf(id) < 0.01) continue;
			lines.push((v.isPrivate(id) ? '🔒 ' : '🔊 ') + name);
		}
		if (v.silenced) lines.push(t('The host has muted you.'));
		else if (v.testActive) lines.push(t('Local test'));
		else if (v.micOn) {
			const target = v.audience
				? '🔒 ' + (peers?.get(v.audience) ?? '…')
				: v.teamOnly
					? t('Team only')
					: t('Everyone');
			lines.push(t('You') + ' → ' + target);
		}
		badge.describe(lines.join('\n'));
	}

	open(): void {
		if (this.isOpen || this.leaving || !this.port.inRoom()) return;
		const panel = document.createElement(RoomPanel.tag) as RoomPanel;
		panel.port = this.port;
		if (this.voice) panel.voice = this.voice;
		panel.t = this.t;
		panel.activity = this.activity;
		panel.infoShowsPanel = this.infoShowsPanel;
		if (this.save) panel.save = this.save;
		panel.onLeave = () => this.leave();
		const sendAttention = this.sendAttention;
		if (sendAttention) panel.onAttention = sendAttention;
		this.panel = panel;
		this.show(panel);
	}

	close(): void {
		if (this.isOpen) void this.panel!.close();
	}

	/**
	 * Ask the player whether to leave the room: for a host with company, whom to hand it to or
	 * whether to close it. Their answer arrives at {@link RoomPort.leave}.
	 */
	leave(): void {
		if (this.leaving?.isConnected || !this.port.inRoom()) return;
		const panel = document.createElement(LeavePanel.tag) as LeavePanel;
		panel.port = this.port;
		panel.t = this.t;
		this.leaving = panel;
		this.show(panel);
	}

	/** A line of the game's own among the joined / left notices. Translated. */
	say(text: string): void {
		if (this.port.inRoom()) {
			this.activity.history.unshift(new Date().toTimeString().slice(0, 5) + '  ' + text);
			this.activity.history.length = Math.min(50, this.activity.history.length);
		}
		this.toasts.say(text);
		this.panel?.requestUpdate();
	}

	notify(text: string): void {
		this.say(text);
		if (!this.activity.dnd) this.sounds.play('attention');
	}

	toggle(): void {
		if (this.isOpen) this.close();
		else this.open();
	}

	dispose(): void {
		window.removeEventListener('blur', this.release);
		this.offChange();
		window.removeEventListener('keydown', this.onKey);
		window.removeEventListener('keyup', this.onKeyUp);
		window.removeEventListener('blur', this.blurPanelPress);
		this.cancelPanelPress();
		this.close();
		if (this.leaving) void this.leaving.close();
		this.toasts.dispose();
		this.showBadge(false);
		this.voice?.dispose();
		this.sounds.dispose();
	}

	//internals=======================================================================

	private show(panel: DguPanel): void {
		this.keepMode(true);
		void UIMaster.instance.showPanel(panel);
	}

	/**
	 * A panel is driven by whoever reached for a controller; the match or lobby under it may be
	 * reading one controller per player. Whatever mode it asks for meanwhile is what it gets back.
	 */
	private keepMode(opening = false): void {
		if (this.panel && !this.panel.isConnected && !opening) this.panel = undefined;
		if (this.leaving && !this.leaving.isConnected && !opening) this.leaving = undefined;
		const cw = ControlWrap.getInstance();
		if (opening || this.panel || this.leaving) {
			if (cw.uiInputMode === UIInputMode.single) return;
			this.modeBefore = cw.uiInputMode;
			cw.uiInputMode = UIInputMode.single;
		} else if (this.modeBefore !== undefined) {
			// Another panel (a pause menu that came up meanwhile) is single-driver too.
			if (!UIMaster.instance.hasPanel) cw.uiInputMode = this.modeBefore;
			this.modeBefore = undefined;
		}
	}

	private beginPanelPress(key: 'tab' | 'info'): void {
		this.panelKeys.add(key);
		if (this.panelPress) return;
		const press = { timer: 0, held: false };
		this.panelPress = press;
		press.timer = window.setTimeout(() => {
			press.held = true;
			this.open();
		}, PANEL_HOLD_MS);
	}

	private endPanelPress(key: 'tab' | 'info'): void {
		if (!this.panelKeys.delete(key) || this.panelKeys.size) return;
		const held = this.panelPress?.held;
		this.cancelPanelPress();
		if (held === false && this.port.inRoom()) this.toggle();
	}

	private cancelPanelPress = (): void => {
		const press = this.panelPress;
		this.panelPress = undefined;
		this.panelKeys.clear();
		if (!press) return;
		window.clearTimeout(press.timer);
		if (press.held) this.close();
	};

	private blurPanelPress = (): void => {
		this.infoBlocked ||= this.panelKeys.has('info');
		this.cancelPanelPress();
	};

	private onKey = (e: KeyboardEvent): void => {
		if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return;
		if (this.panelKeys.has('tab')) {
			e.preventDefault();
			return;
		}
		if (e.repeat || !this.port.inRoom() || !this.tabKey?.() || isTyping(e.target)) return;
		e.preventDefault();
		this.beginPanelPress('tab');
	};

	private onKeyUp = (e: KeyboardEvent): void => {
		if (e.key !== 'Tab' || !this.panelKeys.has('tab')) return;
		e.preventDefault();
		this.endPanelPress('tab');
	};

	/**
	 * Mirror the port's replicated state onto the voice engine, and drop peers who have gone.
	 *
	 * The host's switch is *pulled* from the room rather than pushed by whoever flipped it: it is
	 * replicated room data, so everybody including the host learns about it the same way, and a
	 * host whose own write has not round-tripped yet is not a special case anybody has to write.
	 */
	private isOtherMember(id: string): boolean {
		return this.port.inRoom() && this.port.members().some((m) => m.id === id && !m.isSelf && !m.reconnecting);
	}

	private teammates(members: readonly RoomMember[]): string[] {
		const teams = (m: RoomMember) => new Set(m.players?.flatMap((p) => (p.team === undefined ? [] : [p.team])));
		const self = members.find((m) => m.isSelf);
		const own = self && teams(self);
		if (own?.size !== 1) return [];
		const [team] = own;
		const others = members.filter((m) => !m.isSelf).map((m) => ({ m, teams: teams(m) }));
		if (!others.some((other) => [...other.teams].some((value) => value !== team))) return [];
		return others.filter((other) => other.teams.size === 1 && other.teams.has(team)).map((other) => other.m.id);
	}

	private sync(): void {
		const members = this.port.inRoom() ? this.port.members() : [];
		if (this.voice) {
			this.voice.setAllowed(this.port.inRoom() && this.port.voiceAllowed());
			this.voice.setTeam(this.teammates(members));
			this.voice.setHostMuted(new Set(members.filter((m) => this.port.hostMuted(m.id)).map((m) => m.id)));
		}
		const now = new Map(members.map((m) => [m.id, m.name]));
		const before = this.known;
		for (const id of before?.keys() ?? []) {
			if (now.has(id)) continue;
			this.activity.forget(id);
			this.attentionAt.delete(id);
			this.voice?.forget(id);
		}
		const self = members.find((m) => m.isSelf);
		if (!self || !before?.has(self.id)) {
			this.activity.reset();
			if (
				self &&
				this.port.powers().voice &&
				this.defaultMic?.() &&
				this.voice &&
				['toggle', 'activation'].includes(this.voice.mode)
			)
				void this.voice.setMic(true);
		}
		this.announce(before, members);
		this.known = now.size ? now : null;
		this.knownHost = members.find((m) => m.isHost)?.id ?? '';
	}

	/** Tell this player who came, who went and who runs the room now. */
	private announce(before: ReadonlyMap<string, string> | null, members: readonly RoomMember[]): void {
		const self = members.find((m) => m.isSelf);
		// Just arrived, or just left: nothing happened to anybody else.
		if (!before || !self || !before.has(self.id)) return;
		const t = this.t;
		const here = new Set(members.map((m) => m.id));
		const joined = members.filter((m) => !before.has(m.id));
		const left = [...before].filter(([id]) => !here.has(id));
		for (const m of joined) this.say(t('{{who}} joined the room', { who: m.name }));
		for (const [id, who] of left) this.say(this.goodbye(id, who));
		if (joined.length && !this.activity.dnd) this.sounds.play('join');
		if (left.length && !this.activity.dnd) this.sounds.play('leave');
		const host = members.find((m) => m.isHost);
		if (host && this.knownHost && host.id !== this.knownHost)
			this.say(host.isSelf ? t('You are the host now') : t('{{who}} is the host now', { who: host.name }));
	}

	private goodbye(id: string, who: string): string {
		const t = this.t;
		switch (this.port.departure?.(id)) {
			case 'timeout':
				return t('{{who}} lost connection', { who });
			case 'kicked':
				return t('{{who}} was removed from the room', { who });
			default:
				return t('{{who}} left the room', { who });
		}
	}

	private showBadge(want: boolean): void {
		if (want === !!this.badge) return;
		if (want) {
			this.badge = document.createElement(MicBadge.tag) as MicBadge;
			document.body.appendChild(this.badge);
		} else {
			this.badge?.remove();
			this.badge = undefined;
		}
	}
}

/** Build the panel, its voice engine and its badge. Call once, when the game boots. */
export function initRoomPanel(opts: RoomPanelOpts): RoomPanelController {
	return new RoomPanelController(opts);
}
