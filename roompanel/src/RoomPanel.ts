// The room panel: who is here, how well they are connected, and what the host can do about it.
//
// This is the promotion of what used to be a dev-only overlay in one game — raw DOM, mouse-only,
// F8, honest about being a debug surface. Everything that made it dev-only is what changed: it is
// a real `DguPanel`, so a gamepad and a keyboard drive every control on it (root AGENTS.md #13),
// and it is opened by `info` from wherever you already are rather than by a function key nobody
// outside the project knows about.
//
// Two rules hold everywhere below:
//
//   · **A joiner sees, a host acts.** Names, ping and route are for everybody — "your opponent is
//     being relayed" is the difference between thinking the game is bad and knowing the network
//     is. Kick, hand over, tune, and the global voice switch exist only for the host, and are not
//     drawn at all for anyone else. Not drawn-and-locked: a control that can never work here is
//     noise, unlike one that *could* work and currently cannot.
//   · **Hiding follows capability, then role.** {@link RoomPowers} says what the transport can do
//     at all; `isHost` says whether you may. Both, in that order, before a control exists.

import { DguPanel, AlertPanel, register, html, repeat } from 'domgameui';
import { NO, type Input } from 'controlwrap';
import type { RoomMember, RoomPort, Translate } from './types';
import type { VoiceChat, MicFault } from './voice/VoiceChat';
import { ensureStyle } from './style';
import './controls';

/** How often the numbers that move by themselves — ping, route, the tuner's own output — refresh. */
const POLL_MS = 500;

const MIC_ON = '🎤';
const MIC_OFF = '🔇';
const HEAR = '🔊';
const DEAF = '🔇';

const id = (s: string) => s;

export class RoomPanel extends DguPanel {
	static readonly tag = 'rp-panel';
	static suspendOnExit = false;

	/** Set as properties before `showPanel` — see {@link openRoomPanel}. */
	declare port: RoomPort;
	declare voice?: VoiceChat;
	t: Translate = id;

	private off: (() => void)[] = [];
	private timer: ReturnType<typeof setInterval> | undefined;
	/**
	 * The sliders' own values, kept here rather than read from the port each render.
	 *
	 * The tuner's numbers land *later* than the request that caused them, so a panel that mirrored
	 * the port would snap a slider back to the old value in the middle of a drag and then forward
	 * again when the answer arrived. Followed only while `auto` is driving, which is the one case
	 * where the port is the author and this panel is not.
	 */
	private delay = 0;
	private rollback = 0;

	connectedCallback(): void {
		ensureStyle();
		super.connectedCallback();
		const tune = this.port.tuning();
		this.delay = tune?.inputDelay ?? 0;
		this.rollback = tune?.rollbackFrames ?? 0;
		this.off.push(this.port.onChange(() => this.requestUpdate()));
		if (this.voice) this.off.push(this.voice.onChange(() => this.requestUpdate()));
		this.timer = setInterval(() => this.poll(), POLL_MS);
	}

	disconnectedCallback(): void {
		for (const f of this.off) f();
		this.off = [];
		if (this.timer) clearInterval(this.timer);
		this.timer = undefined;
		super.disconnectedCallback();
	}

	captureInput(ip: Input): boolean {
		if (NO(ip)) {
			void this.close();
			return true;
		}
		return super.captureInput(ip);
	}

	/**
	 * `info` is not handled here on purpose: it is the key that *opened* this panel, and it is
	 * read one layer out (see controller.ts) from the raw system channel, before any cursor is
	 * consulted. Consuming it here as well would close the panel and reopen it in the same frame.
	 */
	private poll(): void {
		const tune = this.port.tuning();
		if (tune?.autoDelay) this.delay = tune.inputDelay;
		if (tune?.autoRollback) this.rollback = tune.rollbackFrames;
		this.requestUpdate();
	}

	//actions=========================================================================

	private async doKick(m: RoomMember): Promise<void> {
		const t = this.t;
		const ok = await AlertPanel.confirm(
			html`${t('Remove {{who}} from the room? They cannot rejoin while it is open.', { who: m.name })}`
		).catch(() => false);
		if (ok) this.port.kick(m.id);
	}

	private async doTransfer(m: RoomMember): Promise<void> {
		const t = this.t;
		const ok = await AlertPanel.confirm(
			html`${t('Make {{who}} the host? You will not be able to take it back.', { who: m.name })}`
		).catch(() => false);
		if (ok) this.port.transferHost(m.id);
	}

	//rendering=======================================================================

	private routeLabel(m: RoomMember): string {
		const t = this.t;
		switch (m.route) {
			case 'direct':
				return t('Direct');
			case 'relay':
				return t('Relayed');
			case 'connecting':
				return t('Connecting…');
			default:
				// Blank, not "unknown": most transports genuinely cannot answer, and an empty cell
				// reads as "not applicable" where the word reads as "something is wrong".
				return '';
		}
	}

	private micButton() {
		const t = this.t;
		const v = this.voice!;
		const on = v.micOn;
		return html`<rp-btn
			data-icon
			?lock=${!v.supported || !v.allowed}
			.on=${on}
			.help=${on ? t('Your microphone is on') : t('Your microphone is off')}
			@callback=${() => v.toggleMic()}
			>${on ? MIC_ON : MIC_OFF}</rp-btn
		>`;
	}

	private row(m: RoomMember) {
		const t = this.t;
		const v = this.voice;
		const powers = this.port.powers();
		const host = this.port.isHost();
		const ping = m.isSelf ? '—' : m.pingMs === undefined ? '—' : `${m.pingMs} ms`;
		const muted = !!v && v.isPeerMuted(m.id);
		return html`<rp-row data-key=${m.id}>
			<span class="rp-dot ${v?.speaking(m.id) ? 'on' : ''}"></span>
			<span class="rp-name">${m.name}${m.isHost ? html` <span class="rp-tag">${t('Host')}</span>` : ''}</span>
			<span class="rp-num">${ping}</span>
			<span class="rp-route">${this.routeLabel(m)}</span>
			${v && m.isSelf ? this.micButton() : ''}
			${
				v && !m.isSelf
					? html`<rp-btn
							data-icon
							?lock=${!v.allowed}
							.help=${muted ? t('Muted for you only') : t('You can hear them')}
							@callback=${() => v.togglePeerMuted(m.id)}
							>${muted ? DEAF : HEAR}</rp-btn
						>`
					: ''
			}
			${
				host && powers.transferHost && !m.isSelf
					? html`<rp-btn data-icon .help=${t('Make host')} @callback=${() => void this.doTransfer(m)}
							>👑</rp-btn
						>`
					: ''
			}
			${
				host && powers.kick && !m.isSelf
					? html`<rp-btn
							data-icon
							data-danger
							.help=${t('Remove from the room')}
							@callback=${() => void this.doKick(m)}
							>✕</rp-btn
						>`
					: ''
			}
		</rp-row>`;
	}

	private tuningRows() {
		const t = this.t;
		const tune = this.port.tuning();
		if (!tune || !this.port.isHost() || !this.port.powers().tuning) return '';
		// A slider and its Auto box are two *rows*, not one row of two controls. A range slider
		// answers left/right itself, so a cursor put beside one inside a horizontal container can
		// never walk back out of it — the island root AGENTS.md #13 is about. Stacked, every
		// control here is one up/down away from the next.
		const slider = (label: string, value: number, auto: boolean, onValue: (n: number) => void) =>
			html`<rp-range
				.label=${label}
				min="0"
				max=${tune.max}
				each="1"
				?lock=${auto}
				.help=${auto ? t('The tuner is setting this — turn Auto off to choose it yourself') : ''}
				.value=${value}
				@callback=${(e: CustomEvent) => onValue(e.detail.value as number)}
			></rp-range>`;
		const autoBox = (label: string, on: boolean, onAuto: (v: boolean) => void) =>
			html`<rp-check
				.label=${label}
				.value=${on}
				@callback=${(e: CustomEvent) => onAuto(e.detail.value as boolean)}
			></rp-check>`;
		return html`<div class="rp-sep"></div>
			${slider(t('Delay frame'), this.delay, tune.autoDelay, (n) => {
				this.delay = n;
				this.port.setTuning({ inputDelay: n });
			})}
			${autoBox(t('Set the delay automatically'), tune.autoDelay, (v) => this.port.setTuning({ autoDelay: v }))}
			${slider(t('Predict frame'), this.rollback, tune.autoRollback, (n) => {
				this.rollback = n;
				this.port.setTuning({ rollbackFrames: n });
			})}
			${autoBox(t('Set the prediction automatically'), tune.autoRollback, (v) =>
				this.port.setTuning({ autoRollback: v })
			)}`;
	}

	/** The one sentence explaining why a control is not doing what the player expects. */
	private note(): string {
		const t = this.t;
		const v = this.voice;
		if (!v) return '';
		if (!v.supported) return t('Voice chat is not available in this build.');
		if (!v.allowed) return t('The host has turned voice chat off for this room.');
		switch (v.fault as MicFault | null) {
			case 'denied':
				return t('Microphone permission was refused. Allow it in your browser settings to talk.');
			case 'nodevice':
				return t('No microphone was found.');
			case 'failed':
				return t('The microphone could not be opened.');
			default:
				return t('Hold {{key}} to turn your microphone on and off.', { key: t('the info key') });
		}
	}

	render() {
		const t = this.t;
		const members = this.port.members();
		const powers = this.port.powers();
		const host = this.port.isHost();
		const note = this.note();
		return html`<div class="rp-head">
				<span class="rp-title">${t('Room')}</span>
				${this.voice ? html`<span>${this.voice.micOn ? MIC_ON : MIC_OFF}</span>` : ''}
			</div>
			<div class="rp-body">
				<rp-list>
					${repeat(
						members,
						(m) => m.id,
						(m) => this.row(m)
					)}
					${
						host && powers.voice && this.voice
							? html`<div class="rp-sep"></div>
									<rp-check
										.label=${t('Allow voice chat in this room')}
										.value=${this.port.voiceAllowed()}
										@callback=${(e: CustomEvent) => this.port.setVoiceAllowed(e.detail.value as boolean)}
									></rp-check>`
							: ''
					}
					${this.tuningRows()}
					<rp-row>
						${
							host && powers.invite
								? html`<rp-btn
										.label=${t('Invite friends')}
										@callback=${() => this.port.invite()}
									></rp-btn>`
								: ''
						}
						<rp-btn .label=${t('Close')} @callback=${() => void this.close()}></rp-btn>
					</rp-row>
				</rp-list>
			</div>
			${note ? html`<div class="rp-note">${note}</div>` : ''}`;
	}
}
register(RoomPanel);
