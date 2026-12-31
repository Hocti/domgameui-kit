import { register, html } from 'domgameui';
import { ConnectPanelBase } from './ConnectPanelBase';
import type { ConnectionDetails, DetailsPort } from './types';
import './controls';

/** The settings most players never need: which server lists the rooms, and a TURN relay of their own. */
export class DetailsPanel extends ConnectPanelBase {
	static readonly tag = 'cp-details';

	declare port: DetailsPort;
	/** Called after the settings are kept and the panel is closed. */
	onSaved: () => void = () => {};

	private initial: ConnectionDetails | null = null;
	private testing = false;
	private diagnosing = false;
	private status: { text: string; tone: 'good' | 'bad' | '' } = { text: '', tone: '' };

	connectedCallback(): void {
		this.initial ??= this.port.load();
		super.connectedCallback();
	}

	private entered(): ConnectionDetails {
		const turn = {
			url: this.field('turn-url'),
			username: this.field('turn-username'),
			credential: this.field('turn-credential'),
		};
		return this.initial?.server === undefined ? { turn } : { server: this.field('server'), turn };
	}

	private say(text: string, tone: 'good' | 'bad' | '' = ''): void {
		this.status = { text, tone };
		this.requestUpdate();
	}

	private save = (): void => {
		const problem = this.port.save(this.entered());
		if (problem) {
			this.say(problem, 'bad');
			return;
		}
		void this.close().then(() => this.onSaved());
	};

	private test = async (): Promise<void> => {
		if (this.testing) return;
		const t = this.t;
		this.testing = true;
		this.say(t('Testing the TURN server…'));
		const ok = await this.port.testTurn(this.entered().turn).catch(() => false);
		this.testing = false;
		if (ok) this.say(t('The TURN server works.'), 'good');
		else this.say(t('The TURN server did not answer, or refused this username and password.'), 'bad');
	};

	private async diagnose(): Promise<void> {
		if (this.diagnosing || !this.port.diagnostics) return;
		this.diagnosing = true;
		this.requestUpdate();
		try {
			await this.port.diagnostics(this.entered(), () => this.isConnected);
		} finally {
			this.diagnosing = false;
			this.requestUpdate();
		}
	}

	render() {
		const t = this.t;
		const { server, turn } = this.initial!;
		const turnField = (name: string, label: string, value: string, placeholder = '', password = false) =>
			html`<cp-field
				name=${name}
				.label=${label}
				value=${value}
				placeholder=${placeholder}
				maxlength="200"
				?password=${password}
			></cp-field>`;
		return html`<div class="cp-title">${this.port.title ?? t('Connection details')}</div>
			<cp-scroll
				><cp-list>
					${
					server === undefined
						? ''
						: html`<div class="cp-step">${t('Room list server')}</div>
								${turnField('server', t('Server'), server)}`
				}
					<div class="cp-step">${t('TURN server')}</div>
					<div class="cp-note">
						${t('Only needed when a room cannot be reached directly. It passes the game along between you. One of you having it is enough.')}
					</div>
					${turnField('turn-url', t('Address'), turn.url, 'turn:example.com:3478')}
					${turnField('turn-username', t('Username'), turn.username)}
					${turnField('turn-credential', t('Password'), turn.credential, '', true)}
					<div class="cp-status ${this.status.tone}">${this.status.text}</div>
					${
					this.port.diagnostics
						? html`<cp-btn
								name="diagnostics"
								?lock=${this.diagnosing}
								@callback=${() => void this.diagnose()}
								>${this.diagnosing ? t('Testing…') : t('Diagnostics')}</cp-btn
							>`
						: ''
				}
				</cp-list></cp-scroll
			>
			<cp-row class="cp-footer" .loopCursor=${false}>
				<cp-btn name="test" ?lock=${this.testing} @callback=${() => void this.test()}>${t('Test TURN')}</cp-btn>
				<cp-btn name="save" @callback=${this.save}>${t('Save')}</cp-btn>
				<cp-btn name="cancel" @callback=${() => void this.close()}>${t('Cancel')}</cp-btn>
			</cp-row>`;
	}
}
register(DetailsPanel);
