import { register, html } from 'domgameui';
import { PastePanelBase } from './PastePanelBase';
import type { JoinCodePort } from './types';
import './controls';

/** Into a room by its code, or by the link that carries it. */
export class JoinCodePanel extends PastePanelBase {
	static readonly tag = 'cp-join-code';

	declare port: JoinCodePort;

	private busy = false;
	private over = false;

	override async close(): Promise<void> {
		if (!this.over) {
			this.over = true;
			if (this.busy) this.port.cancel();
		}
		return super.close();
	}

	protected get pasting(): boolean {
		return !this.busy;
	}

	protected fits(text: string): boolean {
		return this.port.fits(text);
	}

	protected take(text: string): void {
		void this.join(text);
	}

	private async join(text: string): Promise<void> {
		this.busy = true;
		this.say(this.t('Connecting…'));
		try {
			await this.port.join(text);
		} catch (err) {
			if (this.over) return;
			this.busy = false;
			this.say('');
			this.port.failed(err);
			return;
		}
		this.over = true;
		await this.close();
		this.port.joined();
	}

	render() {
		const t = this.t;
		return html`<div class="cp-title">${t('Join by room code')}</div>
			<cp-scroll
				><cp-list>
					<div class="cp-step">${t('Copy the room code or the invite link, then paste it here')}</div>
					${this.renderPaste(t('Paste and join'))} ${this.renderStatus()}
				</cp-list></cp-scroll
			>
			<cp-btn class="cp-footer" name="cancel" @callback=${() => void this.close()}>${t('Cancel')}</cp-btn>`;
	}
}
register(JoinCodePanel);
