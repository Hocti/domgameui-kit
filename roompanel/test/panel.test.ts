// "A joiner sees, a host acts" — the panel's central rule, and the one whose failure is a
// security bug rather than a cosmetic one.
//
// Hiding is not the enforcement (the transport rejects a kick from a non-host regardless), but a
// panel that draws a Kick button for everyone is a panel that teaches players to press something
// that fails, and root AGENTS.md #15 is the reminder that a control drawn is a control reachable.
// The second half is capability: a transport that cannot hand over the room must not show a crown
// that would reject.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { UIMaster } from 'domgameui';
import { RpBtn, RpTalk } from '../src/controls';
import { initRoomPanel, RoomPanelController } from '../src/controller';
import { encodeVoicePacket } from '../src/voice/packet';
import type { RoomMember, RoomPort, RoomPowers } from '../src/types';

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

const ALL: RoomPowers = { kick: true, transferHost: true, invite: true, tuning: false, voice: true };

function port(opts: { host: boolean; powers?: Partial<RoomPowers>; them?: Partial<RoomMember> }): RoomPort {
	return {
		inRoom: () => true,
		selfId: () => 'me',
		isHost: () => opts.host,
		members: () => [
			{ id: 'me', name: 'Me', isSelf: true, isHost: opts.host },
			{ id: 'them', name: 'Them', isSelf: false, isHost: !opts.host, pingMs: 42, ...opts.them },
		],
		powers: () => ({ ...ALL, ...opts.powers }),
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
	};
}

/** Buttons drawn against the *other* player's row — the ones role decides. */
function otherRowButtons(): string[] {
	const row = document.querySelector('rp-row[data-key="them"]');
	return [...(row?.querySelectorAll('rp-btn') ?? [])].map((b) => (b.textContent ?? '').trim());
}

describe('the room panel', () => {
	let root: HTMLDivElement;
	let c: RoomPanelController;

	beforeEach(() => {
		root = document.createElement('div');
		document.body.appendChild(root);
		UIMaster.create(root);
	});

	afterEach(() => {
		c.dispose();
		root.remove();
		document.querySelectorAll('rp-panel').forEach((p) => p.remove());
		UIMaster._resetForTest();
	});

	it('uses reliable preset IDs, acknowledges one caller and shows status with seats', async () => {
		const sendSignal = vi.fn();
		let receive: (from: string, data: Uint8Array) => void = () => {};
		const room = port({
			host: false,
			them: { languages: ['🇭🇰', '🇹🇼'], status: 'Loading', progress: 35, players: [{ name: 'A' }, { name: 'B' }] },
		});
		c = initRoomPanel({
			room,
			voice: {
				selfId: 'me',
				maxBytes: 1200,
				send: () => {},
				sendAttention: () => {},
				sendSignal,
				onPacket(cb) {
					receive = cb;
					return () => {};
				},
			},
		});
		c.open();
		await tick();
		const text = document.querySelector('rp-panel')!.textContent;
		for (const word of ['Loading', '35%', '🇭🇰', '🇹🇼', 'whole device']) expect(text).toContain(word);
		async function press(label: string) {
			const button = [...document.querySelectorAll<RpBtn>('rp-btn')].find((b) => b.textContent?.includes(label));
			expect(button?.doPress()).toBe(true);
			await tick();
		}
		receive('stranger', Uint8Array.of(0));
		receive('them', Uint8Array.of(254));
		await tick();
		expect(document.querySelector('rp-panel')!.textContent).not.toContain('Acknowledge');
		receive('them', Uint8Array.of(0));
		await tick();
		await press('Acknowledge');
		expect(sendSignal).toHaveBeenCalledWith('them', Uint8Array.of(255));
		await press('Quick chat');
		await press('👍 OK');
		expect(sendSignal).toHaveBeenCalledWith('all', Uint8Array.of(1));
	});

	async function open(p: RoomPort): Promise<void> {
		c = initRoomPanel({ room: p, holdFrames: 10 });
		c.open();
		await tick();
	}

	it('shows everyone the room, whoever they are', async () => {
		await open(port({ host: false }));
		const text = document.querySelector('rp-panel')?.textContent ?? '';
		expect(text).toContain('Me');
		expect(text).toContain('Them');
		expect(text).toContain('42 ms');
		expect(text).not.toContain('TURN');
	});

	it('marks a TURN connection, and shows who is being waited for instead of their ping', async () => {
		await open(port({ host: false, them: { turn: true, reconnecting: true } }));
		const row = document.querySelector('rp-row[data-key="them"]')!;
		expect(row.querySelector('.rp-turn')?.textContent).toBe('TURN');
		expect(row.querySelector('.rp-num')?.textContent).toBe('Reconnecting…');
		expect(row.hasAttribute('data-away')).toBe(true);
	});

	it('gives the host a crown and an eviction, and a joiner neither', async () => {
		await open(port({ host: true }));
		expect(otherRowButtons()).toEqual(['👑', '✕']);

		c.dispose();
		document.querySelectorAll('rp-panel').forEach((p) => p.remove());
		await open(port({ host: false }));
		expect(otherRowButtons()).toEqual([]);
	});

	it('draws nothing the transport cannot do, even for the host', async () => {
		await open(port({ host: true, powers: { transferHost: false } }));
		expect(otherRowButtons()).toEqual(['✕']);
	});

	it('offers attention and private speech only on other members and ends a held confirm on release', async () => {
		const sendAttention = vi.fn();
		const stopMic = vi.fn();
		c = initRoomPanel({
			room: port({ host: false }),
			voice: {
				selfId: 'me',
				maxBytes: 1200,
				send: () => {},
				sendAttention,
				onPacket: () => () => {},
			},
			voiceBackend: {
				supported: true,
				level: 0,
				startMic: async () => {},
				stopMic,
				decode: () => {},
				forget: () => {},
				dispose: () => {},
			},
		});
		c.open();
		await tick();
		const buttons = [...document.querySelectorAll<RpBtn>('rp-btn')];
		expect(buttons.find((button) => button.help === 'Send notification sound')?.doPress()).toBe(true);
		expect(sendAttention).toHaveBeenCalledExactlyOnceWith('them');
		expect(document.querySelector('rp-row[data-key="me"] rp-talk')).toBeNull();

		const talk = document.querySelector<RpTalk>('rp-row[data-key="them"] rp-talk')!;
		UIMaster.instance.setActiveComponent(talk);
		UIMaster.instance.sendUITap('confirm');
		await tick();
		c.frame({ ui: { ui_pressing: ['confirm'] } });
		expect(c.voice?.micOn).toBe(true);
		c.frame({ ui: { ui_pressing: [] } });
		expect(c.voice?.micOn).toBe(false);
		expect(stopMic).toHaveBeenCalledOnce();
	});

	it('offers no voice controls when the game asked for none', async () => {
		// No `voice` transport at all — not merely a muted one. Every microphone and speaker
		// control has to be absent, not locked: there is nothing here that could ever work.
		await open(port({ host: true }));
		expect(document.querySelector('rp-panel')?.textContent).not.toContain('🎤');
	});

	it('draws a ring beside each voice button that thickens with that player’s voice, and thins out after', async () => {
		const node = { connect() {}, disconnect() {}, start() {}, gain: { value: 1 }, buffer: null };
		vi.stubGlobal(
			'AudioContext',
			class {
				state = 'running';
				currentTime = 0;
				createGain = () => ({ ...node });
				createBufferSource = () => ({ ...node });
				createBuffer = () => ({ duration: 0.02, getChannelData: () => ({ set() {} }) });
				close = async () => {};
			}
		);
		let say = (_volume: number): void => {};
		c = initRoomPanel({
			room: port({ host: false }),
			voice: {
				selfId: 'me',
				maxBytes: 1200,
				send: () => {},
				onPacket: (cb) => {
					let seq = 0;
					say = (volume) => cb('them', encodeVoicePacket(seq++, [new Uint8Array([volume])], 1200)!);
					return () => {};
				},
			},
			voiceBackend: {
				supported: true,
				level: 0,
				startMic: async () => {},
				stopMic: () => {},
				decode: (_from, frame, onPcm) => onPcm(new Float32Array(8).fill(frame[0]! / 100), 48_000),
				forget: () => {},
				dispose: () => {},
			},
		});
		c.open();
		await tick();
		const frame = (): void => c.frame({ system: undefined, player: {} } as never);
		const ring = (who: string): number =>
			Number(document.querySelector<SVGElement>(`rp-row[data-key=${who}] rp-meter circle`)!.style.strokeWidth);
		frame();
		const silent = ring('them');
		say(2);
		frame();
		const quiet = ring('them');
		say(15);
		frame();
		expect([silent < quiet, quiet < ring('them')]).toEqual([true, true]);
		expect(ring('me')).toBe(silent);
		vi.useFakeTimers({ now: Date.now() + 1000 });
		for (let i = 0; i < 60; i++) frame();
		expect(ring('them')).toBe(silent);
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it('names everybody at each machine, and says which machine only watches', async () => {
		const p = port({ host: false });
		await open({
			...p,
			members: () => [
				{ id: 'me', name: 'Me', isSelf: true, isHost: false, players: [] },
				{
					id: 'them',
					name: 'Them',
					isSelf: false,
					isHost: true,
					players: [{ name: 'Keyboard1', ready: true }, { name: 'Peter' }],
				},
			],
		});
		const rows = [...document.querySelectorAll('rp-row[data-key] .rp-players')].map((r) =>
			(r.textContent ?? '').replace(/\s+/g, ' ').trim()
		);
		expect(rows).toEqual(['Watching', 'Keyboard1 ✓Peter']);
	});

	it('lets a guest read how the match is tuned, and only the host change it', async () => {
		const tuning = () => ({ inputDelay: 3, rollbackFrames: 6, autoDelay: true, autoRollback: false, max: 12 });
		await open({ ...port({ host: false, powers: { tuning: true } }), tuning });
		expect(document.querySelectorAll('rp-range')).toHaveLength(0);
		expect(document.querySelector('rp-panel')!.textContent).toMatch(/Delay frame: Auto \(3\).*Predict frame:\s+6/s);
		c.dispose();
		document.querySelectorAll('rp-panel').forEach((el) => el.remove());
		await open({ ...port({ host: true, powers: { tuning: true } }), tuning });
		expect(document.querySelectorAll('rp-range')).toHaveLength(2);
	});
});

describe('leaving the room', () => {
	let root: HTMLDivElement;
	let c: RoomPanelController;
	let left: number;

	beforeEach(() => {
		root = document.createElement('div');
		document.body.appendChild(root);
		UIMaster.create(root);
		left = 0;
	});

	afterEach(() => {
		c.dispose();
		root.remove();
		UIMaster._resetForTest();
	});

	const ask = async (over: Partial<RoomPort>, host = true, powers: Partial<RoomPowers> = {}) => {
		c = initRoomPanel({ room: { ...port({ host, powers }), leave: () => void left++, ...over } });
		c.leave();
		await tick();
	};
	const buttons = () => [...document.querySelectorAll('rp-leave rp-btn')] as HTMLElement[];
	const labels = () => buttons().map((b) => (b.textContent ?? '').trim());
	const press = async (label: string) => {
		buttons()
			.find((b) => b.textContent!.includes(label))!
			.querySelector('button')!
			.click();
		await tick();
		await tick();
	};

	it('gives a host with company the choice of a successor, and hands over before leaving', async () => {
		const calls: string[] = [];
		await ask({
			transferHost: async (id) => void calls.push(`hand ${id}`),
			leave: () => void calls.push('leave'),
		});
		expect(labels()).toEqual(['👑 Them · 42 ms', 'Close the room for everyone', 'Stay']);
		await press('Them');
		expect(calls).toEqual(['hand them', 'leave']);
		expect(document.querySelector('rp-leave')).toBeNull();
	});

	it('stays in the room and says why when the hand-over fails', async () => {
		await ask({ transferHost: () => Promise.reject(Object.assign(new Error('no path'), { peer: 'them' })) });
		await press('Them');
		expect(left).toBe(0);
		expect(document.querySelector('.rp-problem')!.textContent).toContain('could not take over');
	});

	it('offers no successor to a guest, or while the room cannot change hands', async () => {
		await ask({}, false);
		expect(labels()).toEqual(['Leave', 'Stay']);
		await press('Leave');
		expect(left).toBe(1);
		c.dispose();
		await ask({}, true, { transferHost: false, transferHostNote: 'End the match first.' });
		expect(labels()).toEqual(['Close the room for everyone', 'Stay']);
		expect(document.querySelector('rp-leave')!.textContent).toContain('End the match first.');
	});
});
