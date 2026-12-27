import type { RoomPort, Translate, VoiceTransport } from './types';

// Wire ids are append-only. No user-supplied text is accepted.
const presets = (t: Translate) => [
	`👍 ${t('OK')}`,
	`✋ ${t('Wait a moment')}`,
	`▶ ${t('Start')}`,
	`💤 ${t('Away for a moment')}`,
	`👋 ${t('Back')}`,
	`🔁 ${t('Play again')}`,
	`🔇 ${t('I cannot hear you')}`,
	`📡 ${t('Unstable connection')}`,
	`👏 ${t('Well played')}`,
	`🙏 ${t('Thanks')}`,
	`😅 ${t('Sorry')}`,
	`😂 ${t('Haha')}`,
];
const REPLY = 255;

export class Activity {
	readonly history: string[] = [];
	readonly quiet = new Set<string>();
	dnd = false;
	caller = '';
	private readonly next = new Map<string, number>();
	private readonly pending = new Set<string>();
	private nextSend = 0;
	private nextRing = 0;

	constructor(
		private readonly room: RoomPort,
		private readonly t: Translate,
		private readonly transport: VoiceTransport | undefined,
		private readonly announce: (message: string) => void
	) {}

	get messages() {
		return this.transport?.sendSignal ? presets(this.t) : [];
	}

	get callerName() {
		return this.sender(this.caller)?.name;
	}

	private sender(id: string) {
		return this.room.inRoom() && id
			? this.room.members().find((m) => m.id === id && !m.reconnecting && !m.isSelf)
			: undefined;
	}

	reset() {
		this.history.length = 0;
		this.caller = '';
		this.quiet.clear();
		this.pending.clear();
		this.next.clear();
		this.nextRing = this.nextSend = 0;
	}

	forget(id: string) {
		this.next.delete(id);
		this.pending.delete(id);
		if (id === this.caller) this.caller = '';
	}

	rang(id: string) {
		this.pending.add(id);
	}

	private show(who: string, message: string) {
		const t = this.t;
		this.announce(t('{{who}} · {{message}}', { who, message }));
	}

	receive(id: string, code: number): boolean {
		const sender = this.sender(id);
		if (!sender || this.dnd || this.quiet.has(id)) return false;
		const time = performance.now();
		const t = this.t;
		if (code === 0) {
			if (time < this.nextRing) return false;
			this.nextRing = time + 1500;
			this.caller = id;
			this.announce(t('{{who}} wants your attention', { who: sender.name }));
			return true;
		}
		if (code === REPLY) {
			if (this.pending.delete(id))
				this.announce(t('{{who}} acknowledged your notification', { who: sender.name }));
		} else if (time >= (this.next.get(id) ?? 0) && this.messages[code - 1]) {
			this.next.set(id, time + 1000);
			this.show(sender.name, this.messages[code - 1]!);
		}
		return false;
	}

	send(index: number): boolean {
		const now = performance.now();
		const message = this.messages[index];
		if (!message || !this.room.inRoom() || now < this.nextSend) return false;
		this.nextSend = now + 1000;
		this.transport?.sendSignal?.('all', Uint8Array.of(index + 1));
		const t = this.t;
		this.show(t('You'), message);
		return true;
	}

	reply() {
		if (!this.callerName || !this.transport?.sendSignal) return;
		this.transport.sendSignal(this.caller, Uint8Array.of(REPLY));
		this.caller = '';
	}
}
