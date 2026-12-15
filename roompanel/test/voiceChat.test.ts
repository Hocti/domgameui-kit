import { describe, expect, it } from 'vitest';
import { VoiceChat } from '../src/voice/VoiceChat';
import { encodeVoicePacket } from '../src/voice/packet';
import type { VoiceBackend } from '../src/voice/backend';
import type { VoiceTransport } from '../src/types';

/** A backend whose `startMic` stays pending until the test releases it — the permission prompt. */
function slowBackend() {
	const calls = { start: 0, stop: 0 };
	let release: () => void = () => {};
	const backend: VoiceBackend = {
		supported: true,
		level: 0,
		startMic: () => {
			calls.start++;
			return new Promise<void>((r) => (release = r));
		},
		stopMic: () => void calls.stop++,
		decode: () => {},
		forget: () => {},
		dispose: () => {},
	};
	return { backend, calls, release: () => release() };
}

const transport: VoiceTransport = { selfId: 'me', maxBytes: 1200, send: () => {}, onPacket: () => () => {} };

describe('VoiceChat — the microphone across a pending start', () => {
	it('does not open a second capture when pressed again while the first is pending', async () => {
		const { backend, calls, release } = slowBackend();
		const chat = new VoiceChat(transport, backend);
		const first = chat.setMic(true);
		void chat.setMic(true);
		release();
		await first;
		expect(calls.start).toBe(1);
		expect(chat.micOn).toBe(true);
	});

	it('stays off when turned off before the start resolves', async () => {
		const { backend, release } = slowBackend();
		const chat = new VoiceChat(transport, backend);
		const first = chat.setMic(true);
		await chat.setMic(false);
		release();
		await first;
		expect(chat.micOn).toBe(false);
	});

	it('stays off when the host mutes the room before the start resolves', async () => {
		const { backend, calls, release } = slowBackend();
		const chat = new VoiceChat(transport, backend);
		const first = chat.setMic(true);
		chat.setAllowed(false);
		release();
		await first;
		expect(chat.micOn).toBe(false);
		expect(calls.stop).toBeGreaterThan(0);
	});
});

describe('VoiceChat — this machine’s own voice', () => {
	it('is never played here, whatever sends it back and whatever id this machine has by then', () => {
		let deliver: (from: string, data: Uint8Array) => void = () => {};
		const heard: string[] = [];
		const self = { ...transport, onPacket: (cb: typeof deliver) => ((deliver = cb), () => {}) };
		new VoiceChat(self, { ...slowBackend().backend, decode: (from) => void heard.push(from) });
		const packet = (seq: number) => encodeVoicePacket(seq, [new Uint8Array([1, 2, 3])], 1200)!;
		deliver('me', packet(1));
		self.selfId = 'me-again';
		deliver('me-again', packet(2));
		deliver('friend', packet(1));
		expect(heard).toEqual(['friend']);
	});
});

describe('VoiceChat — somebody the host has silenced', () => {
	it('is played by nobody, and cannot open their own microphone until let back', async () => {
		let deliver: (from: string, data: Uint8Array) => void = () => {};
		const heard: string[] = [];
		const backend: VoiceBackend = {
			supported: true,
			level: 0,
			startMic: async () => {},
			stopMic: () => {},
			decode: (from) => void heard.push(from),
			forget: () => {},
			dispose: () => {},
		};
		const chat = new VoiceChat(
			{
				...transport,
				onPacket: (cb) => {
					deliver = cb;
					return () => {};
				},
			},
			backend
		);
		const packet = (seq: number) => encodeVoicePacket(seq, [new Uint8Array([1, 2, 3])], 1200)!;
		chat.setHostMuted(new Set(['loud']));
		deliver('loud', packet(1));
		deliver('quiet', packet(1));
		expect(heard).toEqual(['quiet']);

		await chat.setMic(true);
		expect(chat.micOn).toBe(true);
		chat.setHostMuted(new Set(['me']));
		expect(chat.micOn).toBe(false);
		await chat.setMic(true);
		expect(chat.micOn).toBe(false);
		chat.setHostMuted(new Set());
		await chat.setMic(true);
		expect(chat.micOn).toBe(true);
		deliver('loud', packet(2));
		expect(heard).toEqual(['quiet', 'loud']);
	});
});
