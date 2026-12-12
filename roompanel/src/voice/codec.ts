// Opus, through WebCodecs.
//
// The types are declared here rather than imported because WebCodecs entered `lib.dom.d.ts` at a
// different TypeScript version than this library supports as a floor, and a library that fails to
// compile on the consumer's TS is worse than one that writes down the four shapes it uses. Every
// constructor is reached through `globalThis`, so a browser without them is a feature check
// ({@link voiceCodecSupported}) rather than a module that throws on import.
//
// 48 kHz mono on the wire and through the codec: it is Opus's native rate. A microphone that runs
// at another rate is brought to it once, in the capture worklet (voice/capture.ts).

export const VOICE_SAMPLE_RATE = 48_000;
export const VOICE_CHANNELS = 1;
/** 20 ms — Opus's sweet spot. Shorter wastes bitrate on headers, longer is heard as lag. */
export const VOICE_FRAME_SAMPLES = 960;
/** Speech at this rate is transparent enough that nobody asks for more, and it is ~60 bytes/frame. */
export const VOICE_BITRATE = 24_000;
/** How long a peer's voice stays silent after its decoder errors, per failure in a row. */
export const DECODER_RETRY_MS = 500;
/** Failures in a row, with no frame decoded between them, after which that voice is given up on. */
export const DECODER_MAX_STRIKES = 5;

type CodecState = 'unconfigured' | 'configured' | 'closed';

interface AudioDataLike {
	readonly duration: number;
	readonly numberOfFrames: number;
	readonly sampleRate: number;
	copyTo(dest: ArrayBufferView, options: { planeIndex: number; format?: string }): void;
	close(): void;
}

interface EncodedChunkLike {
	readonly byteLength: number;
	readonly timestamp: number;
	copyTo(dest: ArrayBufferView): void;
}

interface EncoderLike {
	readonly state: CodecState;
	configure(config: Record<string, unknown>): void;
	encode(data: AudioDataLike): void;
	close(): void;
}

interface DecoderLike {
	readonly state: CodecState;
	configure(config: Record<string, unknown>): void;
	decode(chunk: unknown): void;
	close(): void;
}

type Ctors = {
	AudioEncoder?: new (init: { output: (c: EncodedChunkLike) => void; error: (e: Error) => void }) => EncoderLike;
	AudioDecoder?: new (init: { output: (d: AudioDataLike) => void; error: (e: Error) => void }) => DecoderLike;
	AudioData?: new (init: {
		format: string;
		sampleRate: number;
		numberOfFrames: number;
		numberOfChannels: number;
		timestamp: number;
		data: Float32Array;
	}) => AudioDataLike;
	EncodedAudioChunk?: new (init: { type: 'key' | 'delta'; timestamp: number; data: Uint8Array }) => unknown;
};

const g = globalThis as unknown as Ctors;

/**
 * Can this build encode and decode voice at all?
 *
 * Checked once by the panel and reported as a sentence on screen rather than a silent nothing:
 * "your browser cannot do voice chat" is information, a mic button that never works is a bug
 * report. Note this asks nothing about *permission* — that is a separate refusal, and a separate
 * message, because the two have completely different fixes.
 */
export function voiceCodecSupported(): boolean {
	return !!(g.AudioEncoder && g.AudioDecoder && g.AudioData && g.EncodedAudioChunk);
}

/** Float32 PCM in, Opus frames out. One instance per microphone, i.e. one per process. */
export class OpusEncoder {
	private enc: EncoderLike | undefined;
	private timestamp = 0;

	constructor(
		private readonly onFrame: (frame: Uint8Array) => void,
		private readonly onError: (err: Error) => void
	) {}

	get ready(): boolean {
		return this.enc?.state === 'configured';
	}

	start(): void {
		if (this.enc) return;
		const Enc = g.AudioEncoder!;
		this.enc = new Enc({
			output: (chunk) => {
				const buf = new Uint8Array(chunk.byteLength);
				chunk.copyTo(buf);
				this.onFrame(buf);
			},
			error: this.onError,
		});
		this.enc.configure({
			codec: 'opus',
			sampleRate: VOICE_SAMPLE_RATE,
			numberOfChannels: VOICE_CHANNELS,
			bitrate: VOICE_BITRATE,
		});
		this.timestamp = 0;
	}

	/** `pcm` must be exactly {@link VOICE_FRAME_SAMPLES} long — the capture graph guarantees it. */
	push(pcm: Float32Array): void {
		if (this.enc?.state !== 'configured') return;
		const Data = g.AudioData!;
		const frame = new Data({
			format: 'f32-planar',
			sampleRate: VOICE_SAMPLE_RATE,
			numberOfFrames: pcm.length,
			numberOfChannels: VOICE_CHANNELS,
			timestamp: this.timestamp,
			data: pcm,
		});
		this.timestamp += Math.round((pcm.length / VOICE_SAMPLE_RATE) * 1e6);
		this.enc.encode(frame);
		frame.close();
	}

	stop(): void {
		if (this.enc && this.enc.state !== 'closed') this.enc.close();
		this.enc = undefined;
	}
}

/**
 * One decoder per peer, because an audio decoder is a *stream*: its state depends on every frame
 * before this one. Two people's voices through one decoder is not a mix, it is noise.
 */
export class OpusDecoder {
	private dec: DecoderLike | undefined;
	private timestamp = 0;
	/** Errors since the last frame that decoded. */
	private strikes = 0;
	/** No new decoder before this (`performance.now()`), so a bad stream is not retried per frame. */
	private retryAt = 0;

	constructor(
		private readonly onPcm: (pcm: Float32Array) => void,
		private readonly onError?: (err: Error) => void
	) {}

	private ensure(): DecoderLike | undefined {
		if (this.dec?.state === 'configured') return this.dec;
		if (this.strikes >= DECODER_MAX_STRIKES || performance.now() < this.retryAt) return undefined;
		const Dec = g.AudioDecoder!;
		this.dec = new Dec({
			output: (data) => {
				const pcm = new Float32Array(data.numberOfFrames);
				data.copyTo(pcm, { planeIndex: 0, format: 'f32-planar' });
				data.close();
				this.strikes = 0;
				this.onPcm(pcm);
			},
			error: (err) => {
				// An errored decoder is closed for good, but every Opus frame decodes on its own, so
				// one corrupt datagram is no reason to lose that voice for the session. A new decoder
				// is built after a pause that grows with each failure; a stream that fails that many
				// times running without one good frame is broken at the source, and is left silent.
				this.dec = undefined;
				this.strikes++;
				this.retryAt = performance.now() + DECODER_RETRY_MS * this.strikes;
				this.onError?.(err);
			},
		});
		this.dec.configure({
			codec: 'opus',
			sampleRate: VOICE_SAMPLE_RATE,
			numberOfChannels: VOICE_CHANNELS,
		});
		return this.dec;
	}

	push(frame: Uint8Array): void {
		const dec = this.ensure();
		if (!dec) return;
		const Chunk = g.EncodedAudioChunk!;
		dec.decode(new Chunk({ type: 'key', timestamp: this.timestamp, data: frame }));
		this.timestamp += Math.round((VOICE_FRAME_SAMPLES / VOICE_SAMPLE_RATE) * 1e6);
	}

	stop(): void {
		if (this.dec && this.dec.state !== 'closed') this.dec.close();
		this.dec = undefined;
	}
}
