import { register, html } from 'domgameui';
import { ConnectPanelBase } from './ConnectPanelBase';
import type { ManualPort } from './types';
import './controls';

/** Playing with no server at all: which end of the invite this player is. */
export class ManualPanel extends ConnectPanelBase {
	static readonly tag = 'cp-manual';

	declare port: ManualPort;

	render() {
		const t = this.t;
		return html`<div class="cp-title">${t('Manual connection')}</div>
			<div class="cp-note">
				${t('Works without the room list server. You and your friend send each other a code, by WhatsApp or any chat.')}
			</div>
			<cp-list>
				<cp-btn name="host" @callback=${() => void this.close().then(() => this.port.host())}
					>${t('Open a room and invite friends')}</cp-btn
				>
				<cp-btn name="join" @callback=${() => void this.close().then(() => this.port.join())}
					>${t('I was given an invite')}</cp-btn
				>
				<cp-btn name="back" @callback=${() => void this.close()}>${t('Back')}</cp-btn>
			</cp-list>`;
	}
}
register(ManualPanel);
