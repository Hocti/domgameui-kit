// "A joiner sees, a host acts" — the panel's central rule, and the one whose failure is a
// security bug rather than a cosmetic one.
//
// Hiding is not the enforcement (the transport rejects a kick from a non-host regardless), but a
// panel that draws a Kick button for everyone is a panel that teaches players to press something
// that fails, and root AGENTS.md #15 is the reminder that a control drawn is a control reachable.
// The second half is capability: a transport that cannot hand over the room must not show a crown
// that would reject.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { UIMaster } from 'domgameui';
import { initRoomPanel, RoomPanelController } from '../src/controller';
import type { RoomPort, RoomPowers } from '../src/types';

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

const ALL: RoomPowers = { kick: true, transferHost: true, invite: true, tuning: false, voice: true };

function port(opts: { host: boolean; powers?: Partial<RoomPowers> }): RoomPort {
	return {
		inRoom: () => true,
		selfId: () => 'me',
		isHost: () => opts.host,
		members: () => [
			{ id: 'me', name: 'Me', isSelf: true, isHost: opts.host },
			{ id: 'them', name: 'Them', isSelf: false, isHost: !opts.host, pingMs: 42, route: 'relay' },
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
		expect(text).toContain('Relayed'); // the number *and* the reason for it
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

	it('offers no voice controls when the game asked for none', async () => {
		// No `voice` transport at all — not merely a muted one. Every microphone and speaker
		// control has to be absent, not locked: there is nothing here that could ever work.
		await open(port({ host: true }));
		expect(document.querySelector('rp-panel')?.textContent).not.toContain('🎤');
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
