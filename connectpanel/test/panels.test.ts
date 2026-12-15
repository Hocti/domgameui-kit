import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { UIMaster, auditReachability, describeElement, formatReachability } from 'domgameui';
import {
	openDetails,
	openGuestInvite,
	openHostInvite,
	openManual,
	type DetailsPort,
	type GuestInvitePort,
	type HostInvitePort,
} from '../src/index';

const t = (s: string, o?: Record<string, unknown>) => s.replace(/{{(\w+)}}/g, (_, k: string) => String(o?.[k]));
const settle = () => new Promise((r) => setTimeout(r, 30));

beforeAll(() => {
	UIMaster._resetForTest();
	UIMaster.create(document.body.appendChild(document.createElement('div')));
});

afterEach(async () => {
	await UIMaster.instance.closeAllPanel();
	await settle();
});

async function shown(tag: string): Promise<HTMLElement> {
	await settle();
	return document.querySelector<HTMLElement>(tag)!;
}

const press = async (root: Element, name: string): Promise<void> => {
	root.querySelector(`cp-btn[name=${name}]`)!.dispatchEvent(new Event('callback'));
	await settle();
};

const type = (root: Element, name: string, value: string): void => {
	(root.querySelector(`cp-field[name=${name}]`) as unknown as { value: string }).value = value;
};

async function expectNoIslands(root: Element, count: number): Promise<void> {
	const r = await auditReachability(root);
	expect(r.selectable.length, formatReachability(r)).toBe(count);
	expect(r.unreachable.map(describeElement), formatReachability(r)).toEqual([]);
}

describe('connection details', () => {
	const port = (over: Partial<DetailsPort> = {}): DetailsPort => ({
		load: () => ({ server: 'https://list.example', turn: { url: '', username: '', credential: '' } }),
		save: vi.fn(() => ''),
		testTurn: async () => true,
		...over,
	});

	it('hands back what was typed, and closes', async () => {
		const p = port();
		const saved = vi.fn();
		openDetails(p, t, saved);
		const panel = await shown('cp-details');
		await expectNoIslands(panel, 7);
		type(panel, 'turn-url', 'relay.example ');
		type(panel, 'turn-username', 'u');
		type(panel, 'turn-credential', 'p');
		await press(panel, 'test');
		expect(panel.textContent).toContain('The TURN server works.');
		await press(panel, 'save');
		expect(p.save).toHaveBeenCalledWith({
			server: 'https://list.example',
			turn: { url: 'relay.example', username: 'u', credential: 'p' },
		});
		expect(saved).toHaveBeenCalledOnce();
		expect(panel.isConnected).toBe(false);
	});

	it('stays open on a problem, and has no server field where there is no such choice', async () => {
		openDetails(
			port({ load: () => ({ turn: { url: '', username: '', credential: '' } }), save: () => 'No good.' }),
			t
		);
		const panel = await shown('cp-details');
		await expectNoIslands(panel, 6);
		await press(panel, 'save');
		expect(panel.isConnected).toBe(true);
		expect(panel.textContent).toContain('No good.');
	});
});

it('manual connection: both ends, and back', async () => {
	const join = vi.fn();
	openManual({ host: vi.fn(), join }, t);
	const panel = await shown('cp-manual');
	await expectNoIslands(panel, 3);
	await press(panel, 'join');
	expect(join).toHaveBeenCalledOnce();
});

describe('inviting a friend', () => {
	const port = (over: Partial<HostInvitePort> = {}): HostInvitePort => ({
		createInvite: vi.fn(async () => ({ code: 'CODE', link: 'https://play.example/#join=CODE' })),
		acceptReply: vi.fn(async () => ({ name: 'Bob' })),
		failed: vi.fn(),
		...over,
	});

	it('shows the invite, takes the reply, and offers another', async () => {
		const p = port();
		openHostInvite(p, t);
		const panel = await shown('cp-host-invite');
		expect(panel.querySelector('.cp-qr svg path')!.getAttribute('d')).toContain('h1v1h-1z');
		type(panel, 'reply', 'REPLY');
		await settle();
		await expectNoIslands(panel, 6);
		await press(panel, 'connect');
		expect(p.acceptReply).toHaveBeenCalledWith('REPLY');
		expect(panel.textContent).toContain('Bob has joined.');
		await expectNoIslands(panel, 2);
		await press(panel, 'another');
		expect(p.createInvite).toHaveBeenCalledTimes(2);
	});

	it('shows no link or QR code where the game has no address', async () => {
		openHostInvite(port({ createInvite: async () => ({ code: 'CODE', link: null }) }), t);
		const panel = await shown('cp-host-invite');
		expect(panel.querySelector('.cp-qr')).toBeNull();
		expect(panel.querySelector('cp-btn[name=copy-link]')).toBeNull();
		expect(panel.querySelector('.cp-code')!.textContent).toBe('CODE');
	});

	it('replaces an invite that was used up by a failed connection, and keeps one that was not', async () => {
		let code = 'bad_invite';
		const p = port({ acceptReply: async () => Promise.reject(Object.assign(new Error('x'), { code })) });
		openHostInvite(p, t);
		const panel = await shown('cp-host-invite');
		type(panel, 'reply', 'REPLY');
		await press(panel, 'connect');
		expect(p.createInvite).toHaveBeenCalledTimes(1);
		code = 'peer_unreachable';
		await press(panel, 'connect');
		expect(p.createInvite).toHaveBeenCalledTimes(2);
		expect(p.failed).toHaveBeenCalledTimes(2);
	});
});

describe('joining by invite', () => {
	const waiting = Promise.withResolvers<void>();
	const port = (over: Partial<GuestInvitePort> = {}): GuestInvitePort => ({
		answer: vi.fn(async () => ({ code: 'REPLY', hostName: 'Ann', joined: waiting.promise })),
		cancel: vi.fn(),
		joined: vi.fn(),
		failed: vi.fn(),
		...over,
	});

	it('answers the link it was opened with, waits, and goes in', async () => {
		const entered = Promise.withResolvers<void>();
		const p = port({ answer: vi.fn(async () => ({ code: 'REPLY', hostName: 'Ann', joined: entered.promise })) });
		openGuestInvite(p, t, 'CODE');
		const panel = await shown('cp-guest-invite');
		expect(p.answer).toHaveBeenCalledWith('CODE');
		expect(panel.textContent).toContain('Send this reply code back to Ann');
		await expectNoIslands(panel, 2);
		entered.resolve();
		await settle();
		expect(p.joined).toHaveBeenCalledOnce();
		expect(p.cancel).not.toHaveBeenCalled();
		expect(panel.isConnected).toBe(false);
	});

	it('asks for the invite otherwise, and asks again when it was no good', async () => {
		const p = port({ answer: async () => Promise.reject(new Error('x')) });
		openGuestInvite(p, t);
		const panel = await shown('cp-guest-invite');
		type(panel, 'invite', 'CODE');
		await settle();
		await expectNoIslands(panel, 4);
		await press(panel, 'next');
		expect(p.failed).toHaveBeenCalledOnce();
		expect(panel.querySelector('cp-field[name=invite]')).not.toBeNull();
	});

	it('calls the wait off when closed', async () => {
		const p = port();
		openGuestInvite(p, t, 'CODE');
		const panel = await shown('cp-guest-invite');
		await press(panel, 'cancel');
		expect(p.cancel).toHaveBeenCalledOnce();
		expect(p.joined).not.toHaveBeenCalled();
	});
});
