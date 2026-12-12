// The two halves of the voice path that touch no network: the capture worklet's framing, and what
// a decoder does when a frame breaks it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WORKLET_SOURCE } from '../src/voice/capture';
import {
	DECODER_MAX_STRIKES,
	DECODER_RETRY_MS,
	OpusDecoder,
	VOICE_FRAME_SAMPLES,
	VOICE_SAMPLE_RATE,
} from '../src/voice/codec';

/** Run the worklet source the way an audio thread would, at a context rate of our choosing. */
function micProcessor(contextRate: number) {
	const frames: Float32Array[] = [];
	let Processor!: new (options: unknown) => { process(inputs: Float32Array[][]): boolean };
	new Function('AudioWorkletProcessor', 'registerProcessor', 'sampleRate', WORKLET_SOURCE)(
		class {
			port = { postMessage: (frame: Float32Array) => frames.push(frame) };
		},
		(_name: string, ctor: typeof Processor) => (Processor = ctor),
		contextRate
	);
	const processor = new Processor({
		processorOptions: { frameSize: VOICE_FRAME_SAMPLES, frameRate: VOICE_SAMPLE_RATE },
	});
	/** Feed `seconds` of a sine at `hz`, in the 128-sample blocks an audio thread delivers. */
	const feed = (hz: number, seconds: number): void => {
		const total = Math.round(contextRate * seconds);
		for (let at = 0; at < total; at += 128) {
			const block = new Float32Array(Math.min(128, total - at));
			for (let i = 0; i < block.length; i++) block[i] = Math.sin((2 * Math.PI * hz * (at + i)) / contextRate);
			processor.process([[block]]);
		}
	};
	return { frames, feed };
}

/** Zero crossings per second of the framed output, read as a frequency. */
function frequencyOf(frames: Float32Array[]): number {
	const pcm = frames.flatMap((frame) => [...frame]);
	let crossings = 0;
	for (let i = 1; i < pcm.length; i++) if (pcm[i - 1]! < 0 !== pcm[i]! < 0) crossings++;
	return crossings / 2 / (pcm.length / VOICE_SAMPLE_RATE);
}

describe('the capture worklet', () => {
	it('frames a 48 kHz microphone as it is', () => {
		const mic = micProcessor(48_000);
		mic.feed(440, 1);
		expect(mic.frames).toHaveLength(50); // twenty milliseconds each
		expect(mic.frames.every((frame) => frame.length === VOICE_FRAME_SAMPLES)).toBe(true);
		expect(Math.abs(frequencyOf(mic.frames) - 440)).toBeLessThan(2);
	});

	// A context forced to 48 kHz cannot take a 44.1 kHz microphone in every engine, so the context
	// runs at the device's rate and the worklet is where the voice rate is made.
	it.each([44_100, 96_000, 16_000])(
		'brings a %i Hz microphone to the voice rate without changing its pitch',
		(rate) => {
			const mic = micProcessor(rate);
			mic.feed(440, 1);
			expect(mic.frames.length).toBeGreaterThanOrEqual(49);
			expect(mic.frames.length).toBeLessThanOrEqual(50);
			expect(Math.abs(frequencyOf(mic.frames) - 440)).toBeLessThan(2);
			expect(Math.max(...mic.frames.flatMap((frame) => [...frame]).map(Math.abs))).toBeLessThanOrEqual(1);
		}
	);
});

describe('a peer’s decoder', () => {
	type Init = { output(data: unknown): void; error(err: Error): void };
	let built: (Init & { state: string })[];
	const good = { numberOfFrames: 4, copyTo: () => {}, close: () => {} };

	beforeEach(() => {
		vi.useFakeTimers();
		built = [];
		vi.stubGlobal(
			'AudioDecoder',
			class {
				state = 'unconfigured';
				output: Init['output'];
				error: Init['error'];
				constructor(init: Init) {
					this.output = init.output;
					this.error = (err) => {
						this.state = 'closed';
						init.error(err);
					};
					built.push(this);
				}
				configure(): void {
					this.state = 'configured';
				}
				decode(): void {}
				close(): void {
					this.state = 'closed';
				}
			}
		);
		vi.stubGlobal('EncodedAudioChunk', class {});
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	const frame = new Uint8Array([1, 2, 3]);

	it('comes back after one bad frame instead of staying silent for the session', () => {
		const heard: Float32Array[] = [];
		const decoder = new OpusDecoder((pcm) => heard.push(pcm));
		decoder.push(frame);
		built[0]!.error(new Error('corrupt frame'));

		// Not rebuilt on the very next frame — that would retry a bad stream sixty times a second.
		decoder.push(frame);
		expect(built).toHaveLength(1);

		vi.advanceTimersByTime(DECODER_RETRY_MS);
		decoder.push(frame);
		expect(built).toHaveLength(2);
		built[1]!.output(good);
		expect(heard).toHaveLength(1);
	});

	it('gives up on a stream that never decodes, and waits longer each time before it does', () => {
		const errors: Error[] = [];
		const decoder = new OpusDecoder(
			() => {},
			(err) => errors.push(err)
		);
		for (let strike = 1; strike <= DECODER_MAX_STRIKES; strike++) {
			decoder.push(frame);
			expect(built).toHaveLength(strike);
			built.at(-1)!.error(new Error('still broken'));
			vi.advanceTimersByTime(DECODER_RETRY_MS * strike - 1);
			decoder.push(frame);
			expect(built).toHaveLength(strike);
			vi.advanceTimersByTime(1);
		}
		vi.advanceTimersByTime(60_000);
		decoder.push(frame);
		expect(built).toHaveLength(DECODER_MAX_STRIKES);
		expect(errors).toHaveLength(DECODER_MAX_STRIKES);
	});
});
