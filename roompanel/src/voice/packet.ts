// The wire format for voice, which is four bytes of header and then Opus.
//
// Several encoded frames go in one datagram on purpose. Opus wants 20 ms frames — shorter costs
// bitrate, longer costs latency — but one datagram per 20 ms is 50 packets a second *per peer*,
// on top of the 60 a second the match's own input already sends, and in a four-player mesh that
// is the difference between a busy link and a saturated one. Two frames per packet halves the
// packet rate for 20 ms of added latency, which no one can hear and every router notices.
//
// The sequence number is not for reordering. It is for *discarding*: an audio decoder is a
// stateful stream and cannot be fed a packet older than one it has already seen, so a late
// arrival is dropped rather than played out of order. Sixteen bits wrap every 22 minutes at this
// rate, which {@link seqNewer} handles by comparing on the short arc between the two values.

/** Bumped only if the layout below changes; a peer that reads a version it does not know stays silent. */
export const VOICE_PACKET_VERSION = 1;

const HEADER = 4;

export type VoicePacket = {
	seq: number;
	/** The encoded frames, in the order they were captured. */
	frames: Uint8Array[];
	direct?: boolean;
};

/**
 * Pack frames into one datagram. Returns null when there is nothing to send.
 *
 * Frames past `maxBytes` are **dropped rather than split**: half an Opus frame is not audio, and
 * a caller that respects {@link VoiceTransport.maxBytes} when choosing a bitrate never reaches
 * this. It is a floor under a misconfiguration, not a fragmentation scheme.
 */
export function encodeVoicePacket(
	seq: number,
	frames: readonly Uint8Array[],
	maxBytes: number,
	direct = false
): Uint8Array | null {
	const packed: Uint8Array[] = [];
	let size = HEADER;
	for (const f of frames) {
		if (size + 2 + f.length > maxBytes) break;
		packed.push(f);
		size += 2 + f.length;
	}
	if (packed.length === 0) return null;

	const out = new Uint8Array(size);
	const view = new DataView(out.buffer);
	out[0] = VOICE_PACKET_VERSION;
	out[1] = direct ? 1 : 0;
	view.setUint16(2, seq & 0xffff);
	let at = HEADER;
	for (const f of packed) {
		view.setUint16(at, f.length);
		out.set(f, at + 2);
		at += 2 + f.length;
	}
	return out;
}

/** Null for anything that is not a voice packet this build understands, or is truncated. */
export function decodeVoicePacket(data: Uint8Array): VoicePacket | null {
	if (data.length < HEADER || data[0] !== VOICE_PACKET_VERSION) return null;
	const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
	const seq = view.getUint16(2);
	const frames: Uint8Array[] = [];
	let at = HEADER;
	while (at + 2 <= data.length) {
		const len = view.getUint16(at);
		at += 2;
		if (len === 0 || at + len > data.length) return null; // truncated: trust none of it
		frames.push(data.subarray(at, at + len));
		at += len;
	}
	return frames.length ? { seq, frames, ...(data[1] === 1 ? { direct: true } : {}) } : null;
}

/**
 * Is `seq` ahead of `last`, allowing for the 16-bit wrap?
 *
 * "Ahead" means within half the number space going forward, which is the standard reading of a
 * wrapping counter: at 25 packets a second, half the space is eleven minutes of audio, so
 * anything genuinely newer is inside it and anything outside it is a straggler.
 */
export function seqNewer(seq: number, last: number): boolean {
	return ((seq - last) & 0xffff) < 0x8000 && seq !== last;
}
