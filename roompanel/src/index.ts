export { initRoomPanel, RoomPanelController } from './controller';
export type { FrameInputs } from './controller';
export { RoomPanel } from './RoomPanel';
export { LeavePanel } from './LeavePanel';
export { Toasts } from './Toasts';
export { MicBadge } from './MicBadge';
export { RpBtn, RpCheck, RpRange, RpRow, RpList } from './controls';
export { ensureStyle, CSS } from './style';

export { VoiceChat } from './voice/VoiceChat';
export type { MicFault } from './voice/VoiceChat';
// The audio seam. Implement `VoiceBackend` to put a platform's own voice API (Steam's, say)
// underneath the same panel — see voice/backend.ts for why it covers both encode and decode.
export { WebCodecsVoiceBackend } from './voice/webcodecs';
export type { VoiceBackend, PcmSink } from './voice/backend';
export { voiceCodecSupported, VOICE_BITRATE, VOICE_FRAME_SAMPLES, VOICE_SAMPLE_RATE } from './voice/codec';
export { encodeVoicePacket, decodeVoicePacket, seqNewer, VOICE_PACKET_VERSION } from './voice/packet';
export type { VoicePacket } from './voice/packet';

export type {
	Departure,
	RoomMember,
	RoomPanelOpts,
	RoomPlayer,
	RoomPort,
	RoomPowers,
	Translate,
	TuningPatch,
	TuningState,
	VoiceTransport,
} from './types';
