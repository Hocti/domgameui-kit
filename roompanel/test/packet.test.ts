// The wire format, pinned at its three edges: it round-trips, it refuses anything it did not
// write, and its sequence numbers keep meaning "newer" after they wrap.
//
// The last one is the reason this file exists. A 16-bit counter at 25 packets a second wraps
// every twenty-two minutes, and a naive `seq > last` turns that moment into a peer going silent
// for the rest of the session — with nothing in any log, because every packet is arriving and
// every packet is being dropped on purpose.
import { describe, it, expect } from 'vitest';
import { decodeVoicePacket, encodeVoicePacket, seqNewer } from '../src/voice/packet';

const frame = (n: number, byte: number) => new Uint8Array(n).fill(byte);

describe('voice packets', () => {
	it('round-trips several frames in one datagram', () => {
		const frames = [frame(60, 1), frame(58, 2)];
		const packet = encodeVoicePacket(7, frames, 1200)!;
		const back = decodeVoicePacket(packet)!;
		expect(back.seq).toBe(7);
		expect(back.frames.map((f) => [...f])).toEqual(frames.map((f) => [...f]));
	});

	it('packs only what fits and never splits a frame', () => {
		// Room for the header and one 60-byte frame, and two bytes short of the second.
		const packet = encodeVoicePacket(0, [frame(60, 1), frame(60, 2)], 4 + 2 + 60 + 2 + 59)!;
		expect(decodeVoicePacket(packet)!.frames).toHaveLength(1);
		expect(packet.byteLength).toBeLessThanOrEqual(4 + 2 + 60 + 2 + 59);
	});

	it('returns null rather than an empty packet when nothing fits', () => {
		expect(encodeVoicePacket(0, [frame(60, 1)], 8)).toBeNull();
		expect(encodeVoicePacket(0, [], 1200)).toBeNull();
	});

	it('refuses a foreign or truncated datagram', () => {
		expect(decodeVoicePacket(new Uint8Array([9, 0, 0, 0, 0, 4, 1, 2]))).toBeNull(); // wrong version
		expect(decodeVoicePacket(new Uint8Array([1, 0]))).toBeNull(); // shorter than the header
		const good = encodeVoicePacket(1, [frame(20, 3)], 1200)!;
		expect(decodeVoicePacket(good.subarray(0, good.length - 4))).toBeNull(); // cut short
	});

	it('survives the wrap, which is the only interesting thing about a sequence number', () => {
		expect(seqNewer(1, 0)).toBe(true);
		expect(seqNewer(0, 1)).toBe(false);
		expect(seqNewer(0, 0)).toBe(false);
		expect(seqNewer(2, 0xffff)).toBe(true); // wrapped forward
		expect(seqNewer(0xffff, 2)).toBe(false); // the straggler that follows it
	});
});
