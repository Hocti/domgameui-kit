// One key, two gestures — the thing most likely to be got wrong, and the thing a player notices
// instantly when it is.
//
// The trap it guards is specific: controlwrap raises a UI *tap* on the frame a key goes **down**,
// so anything written against `ui_tap` would open the panel at the start of every hold, and
// holding `info` to open your microphone would flash a panel open in front of you every time. The
// controller therefore counts `ui_pressing` and decides on release, and these pin both halves of
// that decision.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { UIMaster } from 'domgameui';
import { ControlWrap, UIInputMode } from 'controlwrap';
import { initRoomPanel, RoomPanelController } from '../src/controller';
import { RoomSounds } from '../src/RoomSounds';
import type { Departure, RoomMember, RoomPort, VoiceTransport } from '../src/types';

const HOLD = 10;
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

function fakePort(over: Partial<RoomPort> = {}): RoomPort {
	const members: RoomMember[] = [
		{ id: 'me', name: 'Me', isSelf: true, isHost: true },
		{ id: 'them', name: 'Them', isSelf: false, isHost: false, pingMs: 42 },
	];
	return {
		inRoom: () => true,
		selfId: () => 'me',
		isHost: () => true,
		members: () => members,
		powers: () => ({ kick: true, transferHost: true, invite: false, tuning: false, voice: true }),
		kick: () => {},
		transferHost: async () => {},
		leave: () => {},
		hostMuted: () => false,
		setHostMuted: () => {},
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
	for (let i = 0; i < n; i++) c.frame({ system: { ui_pressing: ['info'] } });
	c.frame({ system: { ui_pressing: [] } });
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

	it('samples the opt-in profile once and shows the current outgoing route', async () => {
		c.dispose();
		const pref = vi.fn(() => true);
		const room = fakePort();
		let sync = () => {};
		room.onChange = (cb) => {
			sync = cb;
			return () => {};
		};
		c = initRoomPanel({
			room,
			voice: silentTransport,
			defaultMic: pref,
			voiceBackend: {
				level: 0.1,
				supported: true,
				startMic: async () => {},
				stopMic: () => {},
				decode: () => {},
				forget: () => {},
				dispose: () => {},
			},
		});
		await tick();
		c.frame({});
		expect(document.querySelector('rp-micbadge')?.textContent).toContain('Everyone');
		await c.voice!.setMic(false);
		sync();
		expect(pref).toHaveBeenCalledTimes(1);
		expect(c.voice!.micOn).toBe(false);
	});

	it('keeps voice mode and quiet hours separate from live microphone state', async () => {
		const key = 'roompanel:preferences:test';
		vi.stubGlobal('localStorage', {
			getItem: () => JSON.stringify({ mode: 'hold', dnd: true, threshold: 7, micOn: true }),
		});
		c.dispose();
		const backend = {
			level: 0.1,
			supported: true,
			startMic: async () => {},
			stopMic: () => {},
			decode: () => {},
			forget: () => {},
			dispose: () => {},
		};
		const play = vi.spyOn(RoomSounds.prototype, 'play');
		try {
			c = initRoomPanel({
				room: fakePort(),
				voice: silentTransport,
				defaultMic: () => true,
				voiceBackend: backend,
				voicePreferencesKey: key,
				holdFrames: HOLD,
			});
			await tick();
			expect(c.voice!.micOn).toBe(false);
			expect(c.voice!.threshold).toBe(7);
			c.notify('Test');
			expect(play).not.toHaveBeenCalled();
			for (let i = 0; i < HOLD; i++) c.frame({ system: { ui_pressing: ['info'] } });
			await tick();
			expect(c.voice!.micOn).toBe(true);
			window.dispatchEvent(new Event('blur'));
			expect(c.voice!.micOn).toBe(false);
		} finally {
			play.mockRestore();
			vi.unstubAllGlobals();
		}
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
		c.frame({ system: { ui_pressing: [] } });
		expect(c.isOpen).toBe(false);
		expect(c.voice!.micOn).toBe(false);

		// …and it stays shut: `info` outside a room means nothing.
		press(c, 1);
		expect(c.isOpen).toBe(false);
	});

	it('opens from a controller the system channel does not hear, as during a match', () => {
		c.frame({ system: { ui_pressing: [] }, player: { 101: { ui_pressing: ['info'] } } });
		c.frame({ system: { ui_pressing: [] }, player: { 101: { ui_pressing: [] } } });
		expect(c.isOpen).toBe(true);
	});

	it('enables team voice with human allies and opponents and resets it in the lobby', () => {
		const member = (id: string, ...teams: number[]): RoomMember => ({
			id,
			name: id,
			isSelf: id === 'me',
			isHost: id === 'me',
			players: teams.map((team) => ({ name: id, team })),
		});
		let members = [member('me', 1), member('ally', 1)];
		let changed = () => {};
		c.dispose();
		c = initRoomPanel({
			room: fakePort({
				members: () => members,
				onChange: (cb) => {
					changed = cb;
					return () => {};
				},
			}),
			voice: silentTransport,
		});
		expect(c.voice?.teamAvailable).toBe(false);
		members.push(member('opponent', 2));
		changed();
		expect(c.voice?.teamAvailable).toBe(true);
		c.voice?.setTeamOnly(true);
		expect(c.voice?.teamOnly).toBe(true);
		members = [member('me'), member('ally'), member('opponent')];
		changed();
		expect(c.voice?.teamAvailable).toBe(false);
		expect(c.voice?.teamOnly).toBe(false);
	});

	it('opens on Tab where the game lets it, and only there', () => {
		let free = false;
		c.dispose();
		c = initRoomPanel({ room: fakePort(), holdFrames: HOLD, tabKey: () => free });
		const tab = () => {
			window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', cancelable: true }));
			window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Tab', cancelable: true }));
		};
		tab();
		expect(c.isOpen).toBe(false);
		free = true;
		tab();
		expect(c.isOpen).toBe(true);
	});

	it('gives a non-primary pad the same tap and hold gesture as Tab when enabled', async () => {
		c.dispose();
		c = initRoomPanel({ room: fakePort(), tabKey: () => true, infoShowsPanel: true, voice: silentTransport });
		vi.useFakeTimers();
		try {
			const pad = (down: boolean) => c.frame({ player: { 101: { ui_pressing: down ? ['info'] : [] } } });
			const tab = (down: boolean) =>
				window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key: 'Tab', cancelable: true }));
			for (const gesture of [pad, tab]) {
				gesture(true);
				expect(c.isOpen).toBe(false);
				gesture(false);
				expect(c.isOpen).toBe(true);
				gesture(true);
				gesture(false);
				expect(c.isOpen).toBe(false);
				gesture(true);
				await vi.advanceTimersByTimeAsync(249);
				expect(c.isOpen).toBe(false);
				await vi.advanceTimersByTimeAsync(1);
				expect(c.isOpen).toBe(true);
				gesture(false);
				expect(c.isOpen).toBe(false);
			}
			expect(c.voice!.micOn).toBe(false);
		} finally {
			vi.useRealTimers();
		}
	});

	it('shows the player list while Tab is held and closes it on release', async () => {
		c.dispose();
		c = initRoomPanel({ room: fakePort(), tabKey: () => true });
		vi.useFakeTimers();
		try {
			window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', cancelable: true }));
			expect(c.isOpen).toBe(false);
			await vi.advanceTimersByTimeAsync(250);
			expect(c.isOpen).toBe(true);
			window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Tab', cancelable: true }));
			await vi.advanceTimersByTimeAsync(0);
			expect(c.isOpen).toBe(false);
		} finally {
			vi.useRealTimers();
		}
	});

	it('takes one driver while it is open and gives the match its input mode back', async () => {
		const cw = ControlWrap.getInstance();
		cw.uiInputMode = UIInputMode.multi;
		press(c, 1);
		expect(cw.uiInputMode).toBe(UIInputMode.single);
		// The match starts behind the panel and asks for its own mode.
		cw.uiInputMode = UIInputMode.multi;
		c.frame({});
		expect(cw.uiInputMode).toBe(UIInputMode.single);
		press(c, 1);
		await tick();
		c.frame({});
		expect(cw.uiInputMode).toBe(UIInputMode.multi);
		cw.uiInputMode = UIInputMode.single;
	});
});

describe('what a player is told about the room', () => {
	let root: HTMLDivElement;
	let c: RoomPanelController;
	let room: { me: string; members: RoomMember[] } | null = null;
	let changed = () => {};
	let departures: Record<string, Departure> = {};

	const member = (id: string, isHost = false): RoomMember => ({ id, name: id, isSelf: id === 'me', isHost });
	const toasts = () => [...document.querySelectorAll('.rp-toasts div')].map((d) => d.textContent);

	beforeEach(() => {
		root = document.createElement('div');
		document.body.appendChild(root);
		UIMaster.create(root);
		room = null;
		departures = {};
		c = initRoomPanel({
			room: fakePort({
				inRoom: () => room !== null,
				departure: (id) => departures[id],
				members: () => room?.members ?? [],
				onChange: (cb) => {
					changed = cb;
					return () => {};
				},
			}),
		});
	});

	afterEach(() => {
		c.dispose();
		root.remove();
		UIMaster._resetForTest();
	});

	it('says who came, who went and who runs the room now, and nothing about arriving itself', () => {
		room = { me: 'me', members: [member('bob', true), member('me')] };
		changed();
		expect(toasts()).toEqual([]);
		room.members = [member('bob', true), member('me'), member('cat')];
		changed();
		room.members = [member('me', true), member('cat')];
		changed();
		expect(toasts()).toEqual(['{{who}} joined the room', '{{who}} left the room', 'You are the host now']);
		room = null;
		c.frame({});
		room = { me: 'me', members: [member('dan', true), member('me')] };
		changed();
		expect(toasts()).toHaveLength(3);
	});

	it('plays different sounds from roster events without a frame or an open panel', () => {
		const play = vi.spyOn(RoomSounds.prototype, 'play').mockImplementation(() => {});
		try {
			room = { me: 'me', members: [member('me', true)] };
			changed();
			expect(play).not.toHaveBeenCalled();
			room.members.push(member('friend'));
			changed();
			room.members.pop();
			changed();
			expect(play.mock.calls).toEqual([['join'], ['leave']]);
		} finally {
			play.mockRestore();
		}
	});

	it('tells leaving from losing the connection and from being removed', () => {
		room = { me: 'me', members: [member('me', true), member('ann'), member('bob'), member('cat')] };
		changed();
		departures = { ann: 'left', bob: 'timeout', cat: 'kicked' };
		room.members = [member('me', true)];
		changed();
		expect(toasts()).toEqual([
			'{{who}} left the room',
			'{{who}} lost connection',
			'{{who}} was removed from the room',
		]);
	});
});
