// Where the audio actually comes from and goes back to.
//
// Split out because there is more than one right answer and the right one is not the same on every
// platform. The web backend (voice/webcodecs.ts) is `getUserMedia` + Opus through WebCodecs, and it
// works everywhere this library runs, Electron included — Electron *is* Chromium, so a desktop
// build gets it for free. A Steam build could instead use `ISteamUser`'s own voice API, which
// follows the player's Steam microphone settings and raises no permission prompt, at the cost of a
// main-process round trip per packet.
//
// The seam is drawn to cover **both ends**, encode and decode, because a codec is an agreement:
// two peers on different backends have to be speaking the same one, so a game may not mix them
// within a room. Swapping backends is a build-wide decision, which is exactly why it is one object
// passed in at construction rather than a branch inside {@link VoiceChat}.
//
// Everything above this line — the host's switch, per-peer mutes, packing, sequence numbers,
// scheduling — is backend-independent and stays in VoiceChat.

/** PCM handed back from a decode, at whatever rate the backend produced. */
export type PcmSink = (pcm: Float32Array, sampleRate: number) => void;

export interface VoiceBackend {
	/** False where this machine cannot do voice with this backend at all — no codec, no API. */
	readonly supported: boolean;
	/** This machine's own input level, 0…1. Read every frame by the badge and the panel; must be cheap. */
	readonly level: number;
	/** Omit on backends without browser device selection. */
	input?: MediaTrackConstraints;

	/**
	 * Open the microphone and start producing encoded frames.
	 *
	 * Rejects with whatever the platform rejected with — the caller turns the *name* of the error
	 * into a sentence, because "denied", "no device" and "in use elsewhere" have three different
	 * fixes and one message for all three helps nobody.
	 */
	startMic(onFrame: (frame: Uint8Array) => void): Promise<void>;
	stopMic(): void;
	/** Discard audio captured before the destination changed. Synchronous producers need no reset. */
	resetCapture?(): void;

	/**
	 * Decode one frame from `from`. Per-peer and stateful by nature: an audio decoder's output
	 * depends on every frame before it, so two people through one decoder is noise, not a mix.
	 */
	decode(from: string, frame: Uint8Array, onPcm: PcmSink): void;
	/** That peer is gone — drop their decoder. */
	forget(from: string): void;

	dispose(): void;
}
