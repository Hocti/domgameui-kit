// Playing what arrives, and only what arrives.
//
// Each peer gets its own scheduling cursor and its own gain node — one cursor because two people
// talking are two independent streams whose packets interleave arbitrarily, and one gain node
// because "I don't want to hear *that* person" has to be answerable without asking them to stop
// talking to everybody else.
//
// The cursor runs a little ahead of the clock (JITTER_S) and every decoded frame is scheduled at
// exactly where the last one ended, which is what makes 20 ms fragments sound like a sentence
// instead of a stutter. When it falls behind — a burst of loss, a tab that was throttled, a
// machine that stalled — it is **reset rather than caught up**: playing a backlog at speed is
// worse than the gap it is trying to hide, and the moment those packets described has passed
// anyway. That is the whole contract of unreliable voice, stated as scheduling.

const JITTER_S = 0.06;
/** Past this far out of step, the cursor is wrong rather than late — start again from now. */
const RESYNC_S = 0.4;
/** A voice not heard for this long is silent. Longer than the gap between two packets. */
const HEARD_MS = 150;

type Peer = {
	gain: GainNode;
	/** Where the next frame is scheduled, in AudioContext time. */
	cursor: number;
	muted: boolean;
	level: number;
	heardAt: number;
};

export class VoicePlayback {
	private ctx: AudioContext | undefined;
	private readonly peers = new Map<string, Peer>();
	/** Remembered across peers coming and going: a mute survives someone reconnecting. */
	private readonly muted = new Set<string>();

	/**
	 * Created lazily and resumed on every use.
	 *
	 * An AudioContext made before the page has been interacted with starts suspended, and a game
	 * that built one at startup would hold a silent context and play nothing — with no error
	 * anywhere, which is the hardest kind of nothing to debug. Building it on the first arriving
	 * packet means it is built from inside a session where somebody has already pressed something.
	 */
	private context(): AudioContext {
		if (!this.ctx) this.ctx = new AudioContext();
		if (this.ctx.state === 'suspended') void this.ctx.resume();
		return this.ctx;
	}

	async setOutput(id: string) {
		await (this.context() as AudioContext & { setSinkId(id: string): Promise<void> }).setSinkId(id);
	}
	private peer(id: string): Peer {
		const ctx = this.context();
		let p = this.peers.get(id);
		if (!p) {
			const gain = ctx.createGain();
			gain.connect(ctx.destination);
			p = { gain, cursor: 0, muted: this.muted.has(id), level: 0, heardAt: 0 };
			gain.gain.value = p.muted ? 0 : 1;
			this.peers.set(id, p);
		}
		return p;
	}

	/** One decoded frame from `id`. Sample rate is the context's — the codec guarantees 48 kHz. */
	push(id: string, pcm: Float32Array, sampleRate: number, level: number): void {
		const ctx = this.context();
		const p = this.peer(id);
		p.level = level;
		p.heardAt = Date.now();
		// Still scheduled while muted, so unmuting mid-sentence lands in the middle of it rather
		// than replaying a backlog: the cursor has to keep moving for that to be true.
		const buf = ctx.createBuffer(1, pcm.length, sampleRate);
		buf.getChannelData(0).set(pcm);
		const now = ctx.currentTime;
		if (p.cursor < now || p.cursor > now + RESYNC_S) p.cursor = now + JITTER_S;
		const src = ctx.createBufferSource();
		src.buffer = buf;
		src.connect(p.gain);
		src.start(p.cursor);
		p.cursor += buf.duration;
	}

	setMuted(id: string, muted: boolean): void {
		if (muted) this.muted.add(id);
		else this.muted.delete(id);
		const p = this.peers.get(id);
		if (!p) return;
		p.muted = muted;
		p.gain.gain.value = muted ? 0 : 1;
	}

	isMuted(id: string): boolean {
		return this.muted.has(id);
	}

	/** How loud this peer is right now, 0…1, muted here or not. */
	level(id: string): number {
		const p = this.peers.get(id);
		return p && Date.now() - p.heardAt < HEARD_MS ? p.level : 0;
	}

	/** Drop a peer's stream — they left. Their mute is kept; the rest is not worth remembering. */
	forget(id: string): void {
		this.peers.get(id)?.gain.disconnect();
		this.peers.delete(id);
	}

	dispose(): void {
		for (const id of [...this.peers.keys()]) this.forget(id);
		void this.ctx?.close();
		this.ctx = undefined;
	}
}
