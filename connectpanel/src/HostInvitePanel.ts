import { register, html } from 'domgameui';
import { PastePanelBase } from './PastePanelBase';
import { qrCode } from './qr';
import { copyText, shareButton } from './send';
import type { HostInvitePort, InviteToSend } from './types';
import './controls';

/** The host's side of a manual connection: one invite out, one reply back, for one friend. */
export class HostInvitePanel extends PastePanelBase {
	static readonly tag = 'cp-host-invite';

	declare port: HostInvitePort;

	private invite: InviteToSend | null = null;
	private connecting = false;
	/** The friend who has just come in; the panel then offers the next invite. */
	private guest = '';

	connectedCallback(): void {
		super.connectedCallback();
		void this.prepare();
	}

	private prepare = async (): Promise<void> => {
		this.invite = null;
		this.guest = '';
		this.clearPasted();
		this.say('');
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
		if (await copyText(text)) this.say(this.t('Copied. Send it to one friend.'), 'good');
		else this.say(this.t('Could not copy. Select the text and copy it yourself.'), 'bad');
	};

	protected get pasting(): boolean {
		return this.invite !== null && !this.guest && !this.connecting;
	}

	protected fits(text: string): boolean {
		return this.port.fits(text);
	}

	protected take(text: string): void {
		void this.connect(text);
	}

	private async connect(text: string): Promise<void> {
		this.connecting = true;
		this.say(this.t('Connecting…'));
		try {
			this.guest = (await this.port.acceptReply(text)).name;
		} catch (err) {
			this.connecting = false;
			this.say('');
			this.port.failed(err);
			// A connection that was tried and failed has used its invite up.
			if ((err as { code?: string }).code === 'peer_unreachable') void this.prepare();
			return;
		}
		this.connecting = false;
		this.say('');
	}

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
		return html`<cp-scroll
				><div class="cp-columns">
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
						<div class="cp-step">
							<b>2</b>${t('Copy the reply code they send back, then paste it here')}
						</div>
						${this.renderPaste(t('Paste and connect'))} ${this.renderStatus()}
						<div class="cp-note">
							${t('One invite is for one friend. Keep the game open until they are in.')}
						</div>
					</cp-list>
				</div></cp-scroll
			>
			<cp-btn class="cp-footer" name="close" @callback=${() => void this.close()}
				>${t('Back to the room')}</cp-btn
			>`;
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
