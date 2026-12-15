import { register, html } from 'domgameui';
import { ConnectPanelBase } from './ConnectPanelBase';
import { copyText, shareButton } from './send';
import type { GuestInvitePort } from './types';
import './controls';

/** The guest's side: an invite in, a reply out, then waiting for the host to use it. */
export class GuestInvitePanel extends ConnectPanelBase {
	static readonly tag = 'cp-guest-invite';

	declare port: GuestInvitePort;
	/** The invite, when the page was opened by its link. Otherwise it is asked for. */
	invite = '';

	private busy = false;
	private reply: { code: string; hostName: string } | null = null;
	private status = '';
	private over = false;

	connectedCallback(): void {
		super.connectedCallback();
		if (this.invite) void this.answer(this.invite);
	}

	override async close(): Promise<void> {
		if (!this.over) {
			this.over = true;
			this.port.cancel();
		}
		return super.close();
	}

	private answer = async (text: string): Promise<void> => {
		if (!text || this.busy) return;
		this.busy = true;
		this.status = this.t('Preparing your reply…');
		this.requestUpdate();
		try {
			const { code, hostName, joined } = await this.port.answer(text);
			this.reply = { code, hostName };
			this.status = '';
			this.requestUpdate();
			await joined;
		} catch (err) {
			if (this.over) return;
			this.busy = false;
			this.reply = null;
			this.status = '';
			this.requestUpdate();
			this.port.failed(err);
			return;
		}
		this.over = true;
		await this.close();
		this.port.joined();
	};

	private paste = async (): Promise<void> => {
		const text = await navigator.clipboard.readText().catch(() => '');
		if (!text) {
			this.status = this.t('Could not read the clipboard. Paste into the box instead.');
			this.requestUpdate();
			return;
		}
		this.setField('invite', text.trim());
		await this.answer(text);
	};

	private copy = async (text: string): Promise<void> => {
		this.status = (await copyText(text))
			? this.t('Copied. Send it back to whoever invited you.')
			: this.t('Could not copy. Select the text and copy it yourself.');
		this.requestUpdate();
	};

	private renderAsk() {
		const t = this.t;
		return html`<cp-list>
			<div class="cp-step">${t('Paste the invite link or code')}</div>
			<cp-field
				name="invite"
				maxlength="4000"
				placeholder=${t('Invite link or code')}
				?lock=${this.busy}
				@input=${() => this.requestUpdate()}
			></cp-field>
			<cp-row .loopCursor=${false}>
				<cp-btn name="paste" ?lock=${this.busy} @callback=${() => void this.paste()}
					>${t('Paste and go on')}</cp-btn
				>
				<cp-btn
					name="next"
					?lock=${this.busy || !this.field('invite')}
					@callback=${() => void this.answer(this.field('invite'))}
					>${t('Go on')}</cp-btn
				>
			</cp-row>
			<div class="cp-status">${this.status}</div>
			<cp-btn name="cancel" @callback=${() => void this.close()}>${t('Cancel')}</cp-btn>
		</cp-list>`;
	}

	private renderReply({ code, hostName }: { code: string; hostName: string }) {
		const t = this.t;
		return html`<cp-list>
			<div class="cp-step"><b>1</b>${t('Send this reply code back to {{who}}', { who: hostName })}</div>
			<div class="cp-code">${code}</div>
			<cp-row .loopCursor=${false}>
				<cp-btn name="copy" @callback=${() => void this.copy(code)}>${t('Copy reply code')}</cp-btn>
				${shareButton(t('Share'), code)}
			</cp-row>
			<div class="cp-status good">${this.status}</div>
			<div class="cp-step"><b>2</b>${t('Wait here. You go in as soon as they paste it.')}</div>
			<div class="cp-note">
				${t('Keep this page open. If nothing happens 30 seconds after they paste it, your networks block a direct connection: set a TURN server in Connection details, then ask for a new invite.')}
			</div>
			<cp-btn name="cancel" @callback=${() => void this.close()}>${t('Cancel')}</cp-btn>
		</cp-list>`;
	}

	render() {
		return html`<div class="cp-title">${this.t('Join by invite')}</div>
			${this.reply ? this.renderReply(this.reply) : this.renderAsk()}`;
	}
}
register(GuestInvitePanel);
