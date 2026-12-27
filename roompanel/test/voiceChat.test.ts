import { describe, expect, it } from 'vitest';
import { VoiceChat } from '../src/voice/VoiceChat';
import { decodeVoicePacket, encodeVoicePacket } from '../src/voice/packet';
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

describe('VoiceChat — changing the voice audience', () => {
	function routing() {
		const sent: { to: string; frames: number[] }[] = [];
		let encode: (frame: Uint8Array) => void = () => {};
		const backend = {
			...slowBackend().backend,
			startMic: async (sink: typeof encode) => {
				encode = sink;
			},
		};
		const chat = new VoiceChat(
			{
				...transport,
				send: (to, packet) => {
					sent.push({ to, frames: decodeVoicePacket(packet)!.frames.map((frame) => frame[0]!) });
				},
			},
			backend
		);
		return { chat, sent, frame: (n: number) => encode(Uint8Array.of(n)) };
	}

	it('sends held speech exclusively to its recipient and drops partial packets across route changes', async () => {
		const { chat, sent, frame } = routing();
		await chat.setMic(true);
		chat.setTeam(['ally']);
		chat.setTeamOnly(true);
		frame(1);
		expect(chat.talkTo('other')).toBe(true);
		frame(2);
		frame(3);
		frame(4);
		chat.stopTalkingTo('other');
		frame(5);
		frame(6);
		chat.setTeam([]);
		frame(7);
		frame(8);
		expect(chat.teamOnly).toBe(false);
		expect(sent).toEqual([
			{ to: 'other', frames: [2, 3] },
			{ to: 'ally', frames: [5, 6] },
			{ to: 'all', frames: [7, 8] },
		]);
	});

	it('stops sending on release when the microphone was only opened for the hold', async () => {
		const { chat, sent, frame } = routing();
		expect(chat.talkTo('other')).toBe(true);
		await Promise.resolve();
		frame(1);
		frame(2);
		chat.stopTalkingTo('other');
		frame(3);
		frame(4);
		expect(chat.micOn).toBe(false);
		expect(sent).toEqual([{ to: 'other', frames: [1, 2] }]);
	});
});

describe('local microphone modes', () => {
	it('never sends local test frames or starts private speech during a test', async () => {
		const sent: Uint8Array[] = [];
		let feed: (x: Uint8Array) => void = () => {};
		const chat = new VoiceChat(
			{ ...transport, send: (_, data) => sent.push(data) },
			{
				...slowBackend().backend,
				startMic: async (cb) => {
					feed = cb;
				},
			}
		);
		chat.test(true);
		await Promise.resolve();
		expect(chat.micOn).toBe(true);
		expect(chat.talkTo('them')).toBe(false);
		const speak = () => {
			feed(Uint8Array.of(1));
			feed(Uint8Array.of(2));
		};
		speak();
		expect(sent).toHaveLength(0);
		chat.test(false);
		expect(chat.micOn).toBe(false);
		chat.mode = 'hold';
		await chat.setMic(true);
		speak();
		chat.releaseHold();
		speak();
		expect(sent).toHaveLength(1);
		expect(chat.micOn).toBe(false);
		chat.dispose();
	});

	it('gates quiet audio and ignores mic requests in disabled mode', async () => {
		let sent = 0;
		let feed: (x: Uint8Array) => void = () => {};
		const backend = {
			...slowBackend().backend,
			level: 0,
			startMic: async (cb: typeof feed) => {
				feed = cb;
			},
		};
		const chat = new VoiceChat({ ...transport, send: () => sent++ }, backend);
		chat.mode = 'disabled';
		await chat.setMic(true);
		expect(chat.micOn).toBe(false);
		expect(chat.talkTo('them')).toBe(false);
		chat.mode = 'activation';
		await chat.setMic(true);
		const speak = () => {
			feed(Uint8Array.of(1));
			feed(Uint8Array.of(2));
		};
		speak();
		expect(sent).toBe(0);
		backend.level = 0.1;
		speak();
		expect(sent).toBe(1);
		chat.dispose();
	});
});
