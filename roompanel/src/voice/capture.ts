// The microphone, from `getUserMedia` to fixed-size PCM frames.
//
// Nothing here runs until the player turns their microphone on for the first time, and that is
// deliberate: `getUserMedia` is what raises the browser's permission prompt, and a game that
// raises it during startup — before the player has asked for anything, next to a request they
// cannot connect to any feature — is a game people click "Block" on. Asked at the moment they
// press the mic button, the prompt explains itself.
//
// An AudioWorklet does the framing rather than `MediaStreamTrackProcessor`, which would hand
// WebCodecs its `AudioData` directly and be less code: the processor is Chromium-only, and this
// library has no business being the reason a game does not run in Safari. The worklet source is
// inlined as a Blob because `addModule` takes a URL and a library that shipped a separate .js
// file would need every consumer's bundler configured to copy it.

import { VOICE_FRAME_SAMPLES, VOICE_SAMPLE_RATE } from './codec';

const WORKLET_SOURCE = `
class RpMicProcessor extends AudioWorkletProcessor {
	constructor(options) {
		super();
		this.size = options.processorOptions.frameSize;
		this.buf = new Float32Array(this.size);
		this.at = 0;
	}
	process(inputs) {
		const ch = inputs[0] && inputs[0][0];
		if (!ch) return true;
		for (let i = 0; i < ch.length; i++) {
			this.buf[this.at++] = ch[i];
			if (this.at === this.size) {
				this.port.postMessage(this.buf.slice());
				this.at = 0;
			}
		}
		return true;
	}
}
registerProcessor('rp-mic', RpMicProcessor);
`;

/** Root-mean-square of a frame, 0…1 — what a level meter is actually showing. */
export function rms(pcm: Float32Array): number {
	let sum = 0;
	for (let i = 0; i < pcm.length; i++) sum += pcm[i] * pcm[i];
	return Math.sqrt(sum / pcm.length);
}

export class MicCapture {
	private ctx: AudioContext | undefined;
	private stream: MediaStream | undefined;
	private node: AudioWorkletNode | undefined;
	private source: MediaStreamAudioSourceNode | undefined;
	private moduleUrl: string | undefined;
	/** Bumped by every {@link stop}, so a `start` still awaiting knows it has been overtaken. */
	private generation = 0;

	constructor(private readonly onFrame: (pcm: Float32Array) => void) {}

	get running(): boolean {
		return !!this.node;
	}

	/**
	 * Ask for the microphone and start framing. Rejects with whatever `getUserMedia` rejected
	 * with — the caller turns that into a sentence, because "denied", "no device" and "in use by
	 * another application" are three different things to tell a player.
	 *
	 * The three processing flags are on: this is a voice chat over a game, where the far end is
	 * hearing a room with speakers in it. Without echo cancellation, everyone hears themselves.
	 */
	async start(): Promise<void> {
		if (this.node) return;
		const mine = this.generation;
		// Two awaits below, and the player may press the button again across either of them —
		// the permission prompt in particular can sit there for as long as they like. Anything
		// acquired after a `stop` has to be released here and now, or the mic keeps running with
		// nothing reading it and the browser's recording indicator stays lit all session.
		const stream = await navigator.mediaDevices.getUserMedia({
			audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
		});
		if (mine !== this.generation) {
			for (const track of stream.getTracks()) track.stop();
			return;
		}
		this.stream = stream;
		this.ctx = new AudioContext({ sampleRate: VOICE_SAMPLE_RATE });
		this.moduleUrl = URL.createObjectURL(new Blob([WORKLET_SOURCE], { type: 'text/javascript' }));
		await this.ctx.audioWorklet.addModule(this.moduleUrl);
		if (mine !== this.generation) return; // the stop that overtook us already tore it down
		this.node = new AudioWorkletNode(this.ctx, 'rp-mic', {
			numberOfInputs: 1,
			numberOfOutputs: 0,
			processorOptions: { frameSize: VOICE_FRAME_SAMPLES },
		});
		this.node.port.onmessage = (ev: MessageEvent) => this.onFrame(ev.data as Float32Array);
		this.source = this.ctx.createMediaStreamSource(this.stream);
		this.source.connect(this.node);
	}

	/** Stops the tracks as well as the graph — the browser's "recording" indicator is a promise. */
	stop(): void {
		this.generation++;
		this.node?.port.close();
		this.node?.disconnect();
		this.source?.disconnect();
		for (const track of this.stream?.getTracks() ?? []) track.stop();
		void this.ctx?.close();
		if (this.moduleUrl) URL.revokeObjectURL(this.moduleUrl);
		this.node = undefined;
		this.source = undefined;
		this.stream = undefined;
		this.ctx = undefined;
		this.moduleUrl = undefined;
	}
}
