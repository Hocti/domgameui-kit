import { register, html } from 'domgameui';
import { ConnectPanelBase } from './ConnectPanelBase';
import { qrCode } from './qr';
import { copyText, shareButton } from './send';
import type { HostInvitePort, InviteToSend } from './types';
import './controls';

/** The host's side of a manual connection: one invite out, one reply back, for one friend. */
export class HostInvitePanel extends ConnectPanelBase {
	static readonly tag = 'cp-host-invite';

	declare port: HostInvitePort;

	private invite: InviteToSend | null = null;
	private connecting = false;
	/** The friend who has just come in; the panel then offers the next invite. */
	private guest = '';
	private status = '';

	connectedCallback(): void {
		super.connectedCallback();
		void this.prepare();
	}

	private prepare = async (): Promise<void> => {
		this.invite = null;
		this.guest = '';
		this.status = '';
		this.requestUpdate();
		try {
			this.invite = await this.port.createInvite();
		} catch (err) {
			if (!this.isConnected) return;
			await this.close();
			this.port.failed(err);
			return;
		}
		this.dataset.qr = String(this.invite.link !== null);
		this.requestUpdate();
	};

	private copy = async (text: string): Promise<void> => {
		this.status = (await copyText(text))
			? this.t('Copied. Send it to one friend.')
			: this.t('Could not copy. Select the text and copy it yourself.');
		this.requestUpdate();
	};

	private connect = async (text: string): Promise<void> => {
		if (!text || this.connecting) return;
		this.connecting = true;
		this.status = this.t('Connecting…');
		this.requestUpdate();
		try {
			this.guest = (await this.port.acceptReply(text)).name;
		} catch (err) {
			this.connecting = false;
			this.status = '';
			this.requestUpdate();
			this.port.failed(err);
			// A connection that was tried and failed has used its invite up.
			if ((err as { code?: string }).code === 'peer_unreachable') void this.prepare();
			return;
		}
		this.connecting = false;
		this.status = '';
		this.requestUpdate();
	};

	private paste = async (): Promise<void> => {
		const text = await navigator.clipboard.readText().catch(() => '');
		if (!text) {
			this.status = this.t('Could not read the clipboard. Paste into the box instead.');
			this.requestUpdate();
			return;
		}
		this.setField('reply', text.trim());
		await this.connect(text);
	};

	private renderDone() {
		const t = this.t;
		return html`<div class="cp-status good">${t('{{who}} has joined.', { who: this.guest })}</div>
			<cp-list>
				<cp-btn name="done" @callback=${() => void this.close()}>${t('Done')}</cp-btn>
				<cp-btn name="another" @callback=${() => void this.prepare()}>${t('Invite another friend')}</cp-btn>
			</cp-list>`;
	}

	private renderInvite(invite: InviteToSend) {
		const t = this.t;
		const { link, code } = invite;
		return html`<div class="cp-columns">
			${
				link
					? html`<div class="cp-qr">
							${qrCode(link)}
							<div class="cp-note">${t('Scan to join')}</div>
						</div>`
					: ''
			}
			<cp-list>
				<div class="cp-step"><b>1</b>${t('Send this to one friend')}</div>
				<div class="cp-code">${link ?? code}</div>
				<cp-row .loopCursor=${false}>
					${
						link
							? html`<cp-btn name="copy-link" @callback=${() => void this.copy(link)}
									>${t('Copy link')}</cp-btn
								>`
							: ''
					}
					<cp-btn name="copy-code" @callback=${() => void this.copy(code)}>${t('Copy code')}</cp-btn>
					${shareButton(t('Share'), link ?? code)}
				</cp-row>
				<div class="cp-step"><b>2</b>${t('Paste the reply code they send back')}</div>
				<cp-field
					name="reply"
					maxlength="4000"
					placeholder=${t('Reply code')}
					@input=${() => this.requestUpdate()}
				></cp-field>
				<cp-row .loopCursor=${false}>
					<cp-btn name="paste" ?lock=${this.connecting} @callback=${() => void this.paste()}
						>${t('Paste and connect')}</cp-btn
					>
					<cp-btn
						name="connect"
						?lock=${this.connecting || !this.field('reply')}
						@callback=${() => void this.connect(this.field('reply'))}
						>${t('Connect')}</cp-btn
					>
				</cp-row>
				<div class="cp-status">${this.status}</div>
				<div class="cp-note">${t('One invite is for one friend. Keep the game open until they are in.')}</div>
				<cp-btn name="close" @callback=${() => void this.close()}>${t('Back to the room')}</cp-btn>
			</cp-list>
		</div>`;
	}

	render() {
		const t = this.t;
		return html`<div class="cp-title">${t('Invite a friend')}</div>
			${
				this.guest
					? this.renderDone()
					: this.invite
						? this.renderInvite(this.invite)
						: html`<div class="cp-status">${t('Preparing an invite…')}</div>
								<cp-list
									><cp-btn name="close" @callback=${() => void this.close()}
										>${t('Cancel')}</cp-btn
									></cp-list
								>`
			}`;
	}
}
register(HostInvitePanel);
