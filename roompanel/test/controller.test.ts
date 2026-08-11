// One key, two gestures — the thing most likely to be got wrong, and the thing a player notices
// instantly when it is.
//
// The trap it guards is specific: controlwrap raises a UI *tap* on the frame a key goes **down**,
// so anything written against `ui_tap` would open the panel at the start of every hold, and
// holding `info` to open your microphone would flash a panel open in front of you every time. The
// controller therefore counts `ui_pressing` and decides on release, and these pin both halves of
// that decision.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { UIMaster } from 'domgameui';
import { initRoomPanel, RoomPanelController } from '../src/controller';
import type { RoomMember, RoomPort, VoiceTransport } from '../src/types';

const HOLD = 10;

function fakePort(over: Partial<RoomPort> = {}): RoomPort {
	const members: RoomMember[] = [
		{ id: 'me', name: 'Me', isSelf: true, isHost: true },
		{ id: 'them', name: 'Them', isSelf: false, isHost: false, pingMs: 42, route: 'direct' },
	];
	return {
		inRoom: () => true,
		selfId: () => 'me',
		isHost: () => true,
		members: () => members,
		powers: () => ({ kick: true, transferHost: true, invite: false, tuning: false, voice: true }),
		kick: () => {},
		transferHost: () => {},
		invite: () => {},
		tuning: () => null,
		setTuning: () => {},
		voiceAllowed: () => true,
		setVoiceAllowed: () => {},
		onChange: () => () => {},
		...over,
	};
}

const silentTransport: VoiceTransport = {
	selfId: 'me',
	maxBytes: 1200,
	send: () => {},
	onPacket: () => () => {},
};

/** `n` frames with `info` down, then one with it up — a whole press, as the game loop sees it. */
function press(c: RoomPanelController, n: number): void {
	for (let i = 0; i < n; i++) c.frame({ ui_pressing: ['info'] });
	c.frame({ ui_pressing: [] });
}

describe('the info gesture', () => {
	let root: HTMLDivElement;
	let c: RoomPanelController;

	beforeEach(() => {
		root = document.createElement('div');
		document.body.appendChild(root);
		UIMaster.create(root);
		c = initRoomPanel({ room: fakePort(), voice: silentTransport, holdFrames: HOLD });
	});

	afterEach(() => {
		c.dispose();
		root.remove();
		UIMaster._resetForTest();
	});

	it('opens on a tap and closes on the next one', () => {
		press(c, 1);
		expect(c.isOpen).toBe(true);
		press(c, 1);
		expect(c.isOpen).toBe(false);
	});

	it('does not open on a hold — that press was for the microphone', () => {
		press(c, HOLD + 3);
		expect(c.isOpen).toBe(false);
		// It really did reach the microphone: happy-dom has no WebCodecs, so the attempt lands
		// as `unsupported` rather than nowhere at all.
		expect(c.voice!.fault).toBe('unsupported');
	});

	it('is still a tap one frame short of the hold', () => {
		press(c, HOLD - 1);
		expect(c.isOpen).toBe(true);
	});

	it('closes itself when the room goes away under it', () => {
		let here = true;
		c.dispose();
		c = initRoomPanel({ room: fakePort({ inRoom: () => here }), voice: silentTransport, holdFrames: HOLD });
		press(c, 1);
		expect(c.isOpen).toBe(true);

		here = false; // kicked, or the host closed the room
		c.frame({ ui_pressing: [] });
		expect(c.isOpen).toBe(false);
		expect(c.voice!.micOn).toBe(false);

		// …and it stays shut: `info` outside a room means nothing.
		press(c, 1);
		expect(c.isOpen).toBe(false);
	});
});
