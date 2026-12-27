// The default {@link VoiceBackend}: the microphone through `getUserMedia`, Opus through WebCodecs.
//
// The one that works everywhere this library does, Electron included — a Steam build is Chromium,
// so it needs nothing of its own to have voice chat. See voice/backend.ts for what a Steam-native
// backend would replace and why it is a whole-build decision rather than a per-peer one.

import type { PcmSink, VoiceBackend } from './backend';
import { MicCapture, rms } from './capture';
import { OpusDecoder, OpusEncoder, VOICE_SAMPLE_RATE, voiceCodecSupported } from './codec';

export class WebCodecsVoiceBackend implements VoiceBackend {
	private readonly capture: MicCapture;
	private readonly encoder: OpusEncoder;
	private readonly decoders = new Map<string, OpusDecoder>();
	private onFrame: ((frame: Uint8Array) => void) | undefined;
	private _level = 0;
	input: MediaTrackConstraints = {};

	constructor() {
		this.capture = new MicCapture((pcm) => {
			this._level = rms(pcm);
			this.encoder.push(pcm);
		});
		this.encoder = new OpusEncoder(
			(frame) => this.onFrame?.(frame),
			() => this.stopMic()
		);
	}

	get supported(): boolean {
		return voiceCodecSupported();
	}

	get level(): number {
		return this._level;
	}

	async startMic(onFrame: (frame: Uint8Array) => void): Promise<void> {
		this.onFrame = onFrame;
		this.encoder.start();
		try {
			await this.capture.start(this.input);
		} catch (err) {
			// The encoder is only useful with something feeding it; leaving it configured after a
			// refused microphone means the next attempt inherits a codec in an unknown state. The
			// capture goes too: it may have got as far as an open stream and an AudioContext before
			// failing (a worklet module that will not load), and that stream is a live microphone.
			this.stopMic();
			throw err;
		}
	}

	resetCapture(): void {
		this.capture.resetFrames();
		if (!this.encoder.ready) return;
		this.encoder.stop();
		this.encoder.start();
	}

	stopMic(): void {
		this.capture.stop();
		this.encoder.stop();
		this.onFrame = undefined;
		this._level = 0;
	}

	decode(from: string, frame: Uint8Array, onPcm: PcmSink): void {
		let dec = this.decoders.get(from);
		if (!dec) {
			dec = new OpusDecoder((pcm) => onPcm(pcm, VOICE_SAMPLE_RATE));
			this.decoders.set(from, dec);
		}
		dec.push(frame);
	}

	forget(from: string): void {
		this.decoders.get(from)?.stop();
		this.decoders.delete(from);
	}

	dispose(): void {
		this.stopMic();
		for (const dec of this.decoders.values()) dec.stop();
		this.decoders.clear();
	}
}
