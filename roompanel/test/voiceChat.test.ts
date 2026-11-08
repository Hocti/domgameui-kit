import { describe, expect, it } from 'vitest';
import { VoiceChat } from '../src/voice/VoiceChat';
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
