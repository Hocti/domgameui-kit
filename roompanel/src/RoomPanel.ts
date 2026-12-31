// The room panel: who is here, how well they are connected, and what the host can do about it.
//
// A real `DguPanel`, so a gamepad and a keyboard drive every control on it, opened by `info` from
// wherever you already are.
//
// Two rules hold everywhere below:
//
//   · **A joiner sees, a host acts.** Names, ping and the TURN mark are for everybody — they are
//     the difference between thinking the game is bad and knowing the network is. Kick, hand over, mute for everyone, tune, and the global voice switch exist only for the
//     host, and are not drawn at all for anyone else. Not drawn-and-locked: a control that can never work here is
//     noise, unlike one that *could* work and currently cannot.
//   · **Hiding follows capability, then role.** {@link RoomPowers} says what the transport can do
//     at all; `isHost` says whether you may. Both, in that order, before a control exists.

import { DguPanel, AlertPanel, UIMaster, register, html, repeat, renderKeyText, hintGlyphCtx } from 'domgameui';
import { NO, type Input } from 'controlwrap';
import type { RoomMember, RoomPort, Translate } from './types';
import type { VoiceChat, MicFault } from './voice/VoiceChat';
import { ensureStyle } from './style';
import type { VoiceMeter } from './VoiceMeter';
import './VoiceMeter';
import { VoiceSettings } from './VoiceSettings';
import type { Activity } from './Activity';
import { RpTalk } from './controls';

/** How often the numbers that move by themselves — ping, the TURN mark, the tuner's own output — refresh. */
const POLL_MS = 500;

const MIC_ON = '🎤';
const MIC_OFF = '🔇';
const HEAR = '🔊';
const DEAF = '🔇';
const HOST_MUTE = '📢';
const HOST_MUTED = '🚫';

const id = (s: string) => s;

export class RoomPanel extends DguPanel {
	static readonly tag = 'rp-panel';
	static readonly overGame = true;
	static suspendOnExit = false;

	/** Set as properties before `showPanel` — see {@link openRoomPanel}. */
	declare port: RoomPort;
	declare voice?: VoiceChat;
	declare activity?: Activity;
	save: () => void = () => {};
	private settings?: VoiceSettings;
	private section = '';
	private page = 0;
	private selected: Element | null = null;
	t: Translate = id;
	infoShowsPanel = false;
	/** Ask whether, and how, to leave the room. */
	onLeave: () => void = () => {};
	onAttention?: (id: string) => void;

	/** Who the room is being handed to, while it is. */
	private handing = '';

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
		if (this.voice) this.settings = new VoiceSettings(this.voice, this.t, () => this.requestUpdate(), this.save);
		const tune = this.port.tuning();
		this.delay = tune?.inputDelay ?? 0;
		this.rollback = tune?.rollbackFrames ?? 0;
		this.off.push(this.port.onChange(() => this.requestUpdate()));
		if (this.voice) this.off.push(this.voice.onChange(() => this.requestUpdate()));
		this.timer = setInterval(() => this.poll(), POLL_MS);
	}

	disconnectedCallback(): void {
		if (this.voice?.testActive) this.voice.test(false);
		for (const f of this.off) f();
		this.off = [];
		if (this.timer) clearInterval(this.timer);
		this.timer = undefined;
		super.disconnectedCallback();
	}

	/** Called every rendered frame: how loud everyone is. */
	frame(confirmHeld = false): void {
		const uim = UIMaster.instance;
		if (uim.activeRoot === this && uim.activeComponent && this.selected !== uim.activeComponent) {
			this.selected = uim.activeComponent;
			this.selected.scrollIntoView({ block: 'nearest' });
		}
		for (const button of this.querySelectorAll<RpTalk>(RpTalk.tag)) {
			if (uim.activeRoot !== this || button.lock) button.release();
			else if (!confirmHeld || uim.activeComponent !== button) button.releaseConfirm();
		}
		if (!this.voice) return;
		for (const meter of this.querySelectorAll<VoiceMeter>('rp-meter')) meter.update(this.voice.levelOf(meter.peer));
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
			html`${t('Remove {{who}} from the room? They cannot rejoin while it is open.', { who: m.name })}${m.players?.length ? html`<br />${t('Players removed: {{count}}', { count: m.players.length })} · ${m.players.map((p) => p.name).join(', ')}` : ''}`
		).catch(() => false);
		if (ok) this.port.kick(m.id);
	}

	private async doTransfer(m: RoomMember): Promise<void> {
		const t = this.t;
		const ok = await AlertPanel.confirm(html`${t('Make {{who}} the host?', { who: m.name })}`).catch(() => false);
		if (!ok) return;
		this.handing = m.name;
		this.requestUpdate();
		const problem = await this.port.transferHost(m.id).then(
			() => '',
			() => t('{{who}} could not take over the room. You are still the host.', { who: m.name })
		);
		this.handing = '';
		this.requestUpdate();
		if (problem) void AlertPanel.alert(html`${problem}`).catch(() => {});
	}

	private leave(): void {
		void this.close();
		this.onLeave();
	}

	//rendering=======================================================================

	private micButton() {
		const t = this.t;
		const v = this.voice!;
		const on = v.micOn;
		if (v.mode === 'hold')
			return html`<rp-talk
				data-icon
				?lock=${!v.supported || !v.allowed || v.silenced || v.testActive}
				.help=${t('Push to talk')}
				.begin=${() => {
					void v.setMic(true);
					return true;
				}}
				.end=${() => v.releaseHold()}
				>🎙</rp-talk
			>`;
		return html`<rp-btn
			data-icon
			?lock=${!v.supported || !v.allowed || v.silenced || v.testActive || v.mode === 'disabled'}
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
		const worst = Math.max(m.pingMs ?? 0, (m.jitterMs ?? 0) * 4, (m.lossPercent ?? 0) * 40);
		const signal = worst >= 180 ? '▂' : worst >= 110 ? '▂▄' : worst >= 60 ? '▂▄▆' : '▂▄▆█';
		const ping = m.isSelf || m.pingMs === undefined ? '—' : `${signal} ${m.pingMs} ms`;
		const muted = !!v && v.isPeerMuted(m.id);
		const silenced = this.port.hostMuted(m.id);
		const saved = !host && m.isHost && !m.isSelf ? this.port.hostSaved?.(m.id) : undefined;
		return html`<rp-row data-key=${m.id} ?data-away=${m.reconnecting}>
			<span class="rp-who">
				<span class="rp-identity">
					<span class="rp-name"
						>${m.name}${m.isSelf ? html` <span class="rp-tag">${t('You')}</span>` : ''}
						${m.turn ? html` <span class="rp-turn" title=${t('Connected through a TURN server')}>TURN</span>` : ''}</span
					>
					${m.isHost ? html`<span class="rp-tag">${t('Host')}</span>` : ''}
					${
						saved === undefined
							? ''
							: html`<rp-btn
									name="save-host"
									@callback=${() => {
										this.port.toggleSavedHost?.(m.id);
										this.requestUpdate();
									}}
									>${saved ? t('Unsave room') : t('Save room')}</rp-btn
								>`
					}
				</span>
				${this.playersOf(m)}
				${m.languages?.length ? html`<span>${m.languages.slice(0, 5).join(' ')}</span>` : ''}
				${m.progress !== undefined ? html`<span class="rp-players"><progress max="100" value=${m.progress}></progress> ${Math.round(m.progress)}%</span>` : ''}
				${(m.players?.length ?? 0) > 1 && !m.isSelf && v ? html`<span class="rp-tag">${t('Private speech goes to this whole device')}</span>` : ''}
			</span>
			<span class="rp-num">${m.reconnecting ? t('Reconnecting…') : ping}</span>
			${
				!m.isSelf && this.onAttention
					? html`<rp-btn
							data-icon
							?lock=${m.reconnecting}
							.help=${t('Send notification sound')}
							@callback=${() => this.onAttention?.(m.id)}
							>🔔</rp-btn
						>`
					: ''
			}
			${
				v && !m.isSelf
					? html`<rp-talk
							data-icon
							?lock=${!v.supported || !v.allowed || v.silenced || v.testActive || v.mode === 'disabled' || m.reconnecting}
							.help=${t('Hold to talk privately')}
							.begin=${() =>
								this.port
									.members()
									.some((member) => member.id === m.id && !member.isSelf && !member.reconnecting) &&
								v.talkTo(m.id)}
							.end=${() => v.stopTalkingTo(m.id)}
							>🎙</rp-talk
						>`
					: ''
			}
			${v ? html`<rp-meter .peer=${m.id}></rp-meter>` : ''} ${v && m.isSelf ? this.micButton() : ''}
			${
				v && !m.isSelf
					? html`<rp-btn
							data-icon
							?lock=${!v.allowed || silenced}
							.help=${muted ? t('Muted for you only') : t('You can hear them')}
							@callback=${() => v.togglePeerMuted(m.id)}
							>${muted ? DEAF : HEAR}</rp-btn
						>`
					: ''
			}
			${
				v && host && powers.voice && !m.isSelf
					? html`<rp-btn
							data-icon
							?lock=${!v.allowed}
							.on=${silenced}
							.help=${silenced ? t('Muted for everyone') : t('Mute for everyone')}
							@callback=${() => this.port.setHostMuted(m.id, !silenced)}
							>${silenced ? HOST_MUTED : HOST_MUTE}</rp-btn
						>`
					: ''
			}
			${
				host && powers.transferHost && !m.isSelf
					? html`<rp-btn
							data-icon
							?lock=${!!this.handing}
							.help=${t('Make host')}
							@callback=${() => void this.doTransfer(m)}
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

	private playersOf(m: RoomMember) {
		const t = this.t;
		if (!m.players && !m.status) return '';
		return html`<span class="rp-players">
			${m.status ? html`<span>${m.status}</span>` : ''}
			${m.players && !m.players.length && !m.status ? html`<span>${t('Watching')}</span>` : ''}
			${m.players?.map(
				(p) =>
					html`<span
						>${p.color ? html`<i style="background:${p.color}"></i>` : ''}${p.name}${p.ready ? ' ✓' : ''}</span
					>`
			)}
		</span>`;
	}

	/** What the icon buttons of the rows mean, for the ones this player has. */
	private legend() {
		const t = this.t;
		const powers = this.port.powers();
		const host = this.port.isHost();
		if (!this.port.members().some((m) => !m.isSelf)) return '';
		const marks = [
			this.onAttention ? `🔔 ${t('Send notification sound')}` : '',
			this.voice ? `🎙 ${t('Hold to talk privately')}` : '',
			this.voice ? `${HEAR} ${t('Mute for you only')}` : '',
			this.voice && host && powers.voice ? `${HOST_MUTE} ${t('Mute for everyone')}` : '',
			host && powers.transferHost ? `👑 ${t('Make host')}` : '',
			host && powers.kick ? `✕ ${t('Remove from the room')}` : '',
		].filter(Boolean);
		return marks.length ? html`<div class="rp-legend">${marks.map((m) => html`<span>${m}</span>`)}</div>` : '';
	}

	private tuningRows() {
		const t = this.t;
		const tune = this.port.tuning();
		if (!tune || !this.port.powers().tuning) return '';
		if (!this.port.isHost()) {
			const show = (frames: number, auto: boolean) =>
				auto ? (frames ? `${t('Auto')} (${frames})` : t('Auto')) : String(frames);
			return html`<div class="rp-note">
				${t('Delay frame')}: ${show(tune.inputDelay, tune.autoDelay)} · ${t('Predict frame')}:
				${show(tune.rollbackFrames, tune.autoRollback)}
			</div>`;
		}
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
		if (v.silenced) return t('The host has muted you.');
		switch (v.fault as MicFault | null) {
			case 'denied':
				return t('Microphone permission was refused. Allow it in your browser settings to talk.');
			case 'nodevice':
				return t('No microphone was found.');
			case 'failed':
				return t('The microphone could not be opened.');
			default:
				if (v.mode === 'disabled') return t('Microphone disabled');
				if (this.infoShowsPanel)
					return v.mode === 'hold'
						? t('Hold the microphone button to speak.')
						: t('Select the microphone to turn it on or off.');
				if (v.mode === 'hold') return t('Hold %info% to speak.');
				return t('Hold %info% to turn your microphone on and off.');
		}
	}

	private more() {
		const t = this.t;
		const a = this.activity;
		const toggle = (id: string, label: string) =>
			html`<rp-btn
				.on=${this.section === id}
				@callback=${() => {
					if (this.voice?.testActive) this.voice.test(false);
					this.section = this.section === id ? '' : id;
					if (this.section === 'voice') void this.settings?.refresh();
					this.page = 0;
					this.requestUpdate();
				}}
				>${label}</rp-btn
			>`;
		return html`
			${
				a?.callerName && a.messages.length
					? html`<rp-btn
							data-wide
							@callback=${() => {
								a.reply();
								this.requestUpdate();
							}}
							>👍 ${t('Acknowledge {{who}}', { who: a.callerName })}</rp-btn
						>`
					: ''
			}
			<rp-row>
				${a?.messages.length ? toggle('quick', t('Quick chat')) : ''}
				${this.settings ? toggle('voice', t('Voice settings')) : ''}
				${a ? toggle('history', t('Room activity')) : ''}
				${a && this.onAttention ? toggle('bell', t('Notifications')) : ''}
			</rp-row>
			${this.section === 'voice' ? this.settings?.render() : ''}
			${
				this.section === 'quick' && a
					? [0, 3, 6, 9].map(
							(start) =>
								html`<rp-row>
									${a.messages.slice(start, start + 3).map(
										(label, i) =>
											html`<rp-btn
												@callback=${() => {
													if (a.send(start + i)) void this.close();
												}}
												>${label}</rp-btn
											>`
									)}
								</rp-row>`
						)
					: ''
			}
			${
				this.section === 'history' && a
					? html`
							<rp-row
								><rp-btn
									?lock=${this.page === 0}
									@callback=${() => {
										this.page = Math.max(0, this.page - 1);
										this.requestUpdate();
									}}
									>${t('Newer')}</rp-btn
								>
								<rp-btn
									?lock=${(this.page + 1) * 5 >= a.history.length}
									@callback=${() => {
										if ((this.page + 1) * 5 < a.history.length) this.page++;
										this.requestUpdate();
									}}
									>${t('Older')}</rp-btn
								></rp-row
							>
							${a.history.length ? a.history.slice(this.page * 5, this.page * 5 + 5).map((text) => html`<div>${text}</div>`) : t('No activity yet')}
						`
					: ''
			}
			${
				this.section === 'bell' && a
					? html`
							<rp-check
								.label=${t('Do not disturb')}
								.value=${a.dnd}
								@callback=${(e: CustomEvent) => {
									a.dnd = e.detail.value;
									this.save();
									this.requestUpdate();
								}}
							></rp-check>
							${this.port
								.members()
								.filter((m) => !m.isSelf)
								.map(
									(m) =>
										html`<rp-check
											.label=${t('Mute alerts from {{who}}', { who: m.name })}
											.value=${a.quiet.has(m.id)}
											@callback=${(e: CustomEvent) => {
												if (e.detail.value) a.quiet.add(m.id);
												else a.quiet.delete(m.id);
												this.requestUpdate();
											}}
										></rp-check>`
								)}
						`
					: ''
			}
		`;
	}

	render() {
		const t = this.t;
		const members = this.port.members();
		const powers = this.port.powers();
		const host = this.port.isHost();
		const note = this.note();
		return html`<div class="rp-head">
				<span class="rp-title"
					>${this.handing ? t('Handing the room to {{who}}…', { who: this.handing }) : t('Players in the room')}</span
				>
				${this.voice ? html`<span>${this.voice.micOn ? MIC_ON : MIC_OFF}</span>` : ''}
			</div>
			<rp-scroll class="rp-body">
				<rp-list>
					${repeat(
						members,
						(m) => m.id,
						(m) => this.row(m)
					)}
					${this.legend()} ${this.more()}
					${
						this.voice?.teamAvailable
							? html`<rp-check
									?lock=${!this.voice.allowed}
									.label=${this.voice.teamOnly ? t('Voice channel: Team only') : t('Voice channel: Everyone')}
									.value=${this.voice.teamOnly}
									@callback=${(e: CustomEvent) => this.voice?.setTeamOnly(e.detail.value as boolean)}
								></rp-check>`
							: ''
					}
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
					${
						host && powers.manage !== false && this.port.manage
							? html`<rp-btn
									data-wide
									@callback=${() => {
										if (
											this.port.inRoom() &&
											this.port.isHost() &&
											this.port.powers().manage !== false
										)
											this.port.manage?.();
									}}
									>${t('Manage room')}</rp-btn
								>`
							: ''
					}
				</rp-list>
			</rp-scroll>
			<rp-row class="rp-footer">
				${
							host && powers.invite
								? html`<rp-btn
										.label=${t('Invite friends')}
										@callback=${() => this.port.invite()}
									></rp-btn>`
								: ''
						}
				<rp-btn .label=${t('Back')} @callback=${() => void this.close()}></rp-btn>
				<rp-btn
					data-danger
					.label=${host ? t('Close the room') : t('Leave the room')}
					@callback=${() => this.leave()}
				></rp-btn>
			</rp-row>
			${note ? html`<div class="rp-note">${renderKeyText(note, hintGlyphCtx())}</div>` : ''}`;
	}
}
register(RoomPanel);
