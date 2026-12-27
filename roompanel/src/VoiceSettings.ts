import { html } from 'domgameui';
import type { Translate } from './types';
import type { VoiceChat } from './voice/VoiceChat';

/** Local to one panel. Testing is always isolated from the outgoing routes. */
export class VoiceSettings {
	private devices: MediaDeviceInfo[] = [];
	private error = '';
	private selecting = false;
	constructor(
		private readonly voice: VoiceChat,
		private readonly t: Translate,
		private readonly update: () => void,
		private readonly save: () => void
	) {}

	async refresh() {
		if (!this.voice.input || !this.voice.supported) return;
		const t = this.t;
		try {
			this.devices = await navigator.mediaDevices.enumerateDevices();
			this.error = '';
		} catch {
			this.error = t('Cannot list audio devices');
		}
		this.update();
	}

	private device(kind: MediaDeviceKind, current: string, label: string, choose: (id: string) => Promise<void>) {
		const t = this.t;
		const list = this.devices.filter((d) => d.kind === kind && d.deviceId && d.deviceId !== 'default');
		if (!list.length) return '';
		const index = list.findIndex((d) => d.deviceId === current);
		const name = index < 0 ? t('System default') : list[index]?.label || String(index + 1);
		return html`<rp-btn
			data-wide
			?lock=${this.selecting}
			@callback=${async () => {
				if (this.selecting) return;
				this.selecting = true;
				try {
					await choose(list[index + 1]?.deviceId ?? '');
					this.error = '';
				} catch {
					this.error = t('Cannot switch audio device');
				} finally {
					this.selecting = false;
					this.save();
					this.update();
				}
			}}
			>${label} · ${name} ›</rp-btn
		>`;
	}

	render() {
		const v = this.voice;
		const t = this.t;
		const labels = {
			toggle: t('Toggle microphone'),
			hold: t('Push to talk'),
			activation: t('Voice activation'),
			disabled: t('Microphone disabled'),
		};
		const modes = Object.keys(labels) as (keyof typeof labels)[];
		const input = v.input;
		const check = (key: 'echoCancellation' | 'noiseSuppression' | 'autoGainControl', label: string) =>
			html` <rp-check
				.value=${input?.[key] !== false}
				.label=${label}
				@callback=${(e: CustomEvent) => {
					v.setInput({ ...input, [key]: e.detail.value });
					this.save();
					this.update();
				}}
			></rp-check>`;
		return html`
			<rp-btn
				data-wide
				@callback=${() => {
					void v.setMic(false);
					v.mode = modes[(modes.indexOf(v.mode) + 1) % modes.length]!;
					this.save();
					this.update();
				}}
				>${t('Voice mode')} · ${labels[v.mode]} ›</rp-btn
			>
			${
				v.mode === 'activation'
					? html`<rp-range
							.label=${t('Threshold')}
							min="1"
							max="30"
							each="1"
							.value=${v.threshold}
							@callback=${(e: CustomEvent) => {
								v.threshold = e.detail.value;
								this.save();
							}}
						></rp-range>`
					: ''
			}
			<rp-row
				><rp-btn
					?lock=${!v.allowed || v.silenced || !v.supported || v.mode === 'disabled'}
					.on=${v.testActive}
					@callback=${() => {
						v.test(!v.testActive);
						this.update();
					}}
					>${v.testActive ? t('Stop test') : t('Test microphone locally')}</rp-btn
				>
				<rp-meter .peer=${this.voice.selfId}></rp-meter>
				${input ? html`<rp-btn @callback=${() => void this.refresh()}>${t('Refresh devices')}</rp-btn>` : ''}</rp-row
			>
			${this.error ? html`<div role="status">${this.error}</div>` : ''}
			${
				input
					? html`
							${this.device(
								'audioinput',
								typeof input.deviceId === 'string' ? input.deviceId : '',
								t('Microphone'),
								async (id) => {
									const options = { ...input };
									if (id) options.deviceId = id;
									else delete options.deviceId;
									v.setInput(options);
								}
							)}
							${v.outputAvailable ? this.device('audiooutput', v.output, t('Voice output'), (id) => v.setOutput(id)) : ''}
							${check('autoGainControl', t('Automatic gain control'))}
							${check('echoCancellation', t('Echo cancellation'))}
							${check('noiseSuppression', t('Noise suppression'))}
						`
					: ''
			}
		`;
	}
}
