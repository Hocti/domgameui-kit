// Leaving a room. For a guest, one question. For a host with company it is a choice: who runs the
// room from here, or close it for everyone.

import { DguPanel, register, html, repeat } from 'domgameui';
import { NO, type Input } from 'controlwrap';
import type { RoomMember, RoomPort, Translate } from './types';
import { ensureStyle } from './style';
import './controls';

export class LeavePanel extends DguPanel {
	static readonly tag = 'rp-leave';
	static readonly overGame = true;
	static suspendOnExit = false;

	/** Set as properties before `showPanel`. */
	declare port: RoomPort;
	t: Translate = (s) => s;

	private off: (() => void) | undefined;
	/** The member the room is being handed to, while it is. */
	private handing: RoomMember | undefined;
	private problem = '';

	connectedCallback(): void {
		ensureStyle();
		super.connectedCallback();
		this.off = this.port.onChange(() => this.requestUpdate());
	}

	disconnectedCallback(): void {
		this.off?.();
		super.disconnectedCallback();
	}

	captureInput(ip: Input): boolean {
		if (this.handing) return true;
		if (NO(ip)) {
			void this.close();
			return true;
		}
		return super.captureInput(ip);
	}

	private async leave(): Promise<void> {
		if (this.handing) return;
		await this.close();
		this.port.leave();
	}

	private async handTo(next: RoomMember): Promise<void> {
		if (this.handing || !this.port.isHost()) return;
		this.handing = next;
		this.problem = '';
		this.requestUpdate();
		try {
			await this.port.transferHost(next.id);
		} catch (err) {
			this.problem = this.explain(next, (err as { peer?: string } | null)?.peer);
			return;
		} finally {
			this.handing = undefined;
			this.requestUpdate();
		}
		await this.leave();
	}

	private explain(next: RoomMember, peer: string | undefined): string {
		const t = this.t;
		const other = this.port.members().find((m) => m.id === peer);
		if (other && other.id !== next.id)
			return t('{{who}} cannot connect to {{other}}. Choose somebody else, or close the room.', {
				who: next.name,
				other: other.name,
			});
		return t('{{who}} could not take over the room. Choose somebody else, or close the room.', {
			who: next.name,
		});
	}

	private successor(m: RoomMember) {
		const ping = m.pingMs === undefined ? '' : ` · ${m.pingMs} ms`;
		return html`<rp-btn
			data-wide
			data-key=${m.id}
			.label=${`👑 ${m.name}${ping}`}
			@callback=${() => void this.handTo(m)}
		></rp-btn>`;
	}

	private choices() {
		const t = this.t;
		const others = this.port.members().filter((m) => !m.isSelf);
		const host = this.port.isHost();
		const powers = this.port.powers();
		const hand = host && others.length > 0 && powers.transferHost;
		const note = host && others.length > 0 && !hand ? powers.transferHostNote : '';
		return html`${
			hand
				? html`<div class="rp-note">${t('Hand the room to somebody and leave:')}</div>
						${repeat(
								others,
								(m) => m.id,
								(m) => this.successor(m)
							)}
						<div class="rp-sep"></div>`
				: ''
		}
		${note ? html`<div class="rp-note">${note}</div>` : ''}`;
	}

	render() {
		const t = this.t;
		const host = this.port.isHost();
		const others = this.port.members().some((m) => !m.isSelf);
		const go = !host ? t('Leave') : others ? t('Close the room for everyone') : t('Close the room');
		return html`<div class="rp-head">
				<span class="rp-title">${this.port.isHost() ? t('Close the room?') : t('Leave the room?')}</span>
			</div>
			${
				this.handing
					? html`<div class="rp-busy">${t('Handing the room to {{who}}…', { who: this.handing.name })}</div>`
					: ''
			}
			${this.problem ? html`<div class="rp-problem">${this.problem}</div>` : ''}
			<rp-scroll class="rp-body" ?hidden=${!!this.handing}><rp-list>${this.choices()}</rp-list></rp-scroll>
			<rp-list class="rp-footer" ?hidden=${!!this.handing}
				><rp-btn data-wide data-danger .label=${go} @callback=${() => void this.leave()}></rp-btn>
				<rp-btn data-wide .label=${t('Stay')} @callback=${() => void this.close()}></rp-btn
			></rp-list>`;
	}
}
register(LeavePanel);
