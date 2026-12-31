import { register, html } from 'domgameui';
import { PastePanelBase } from './PastePanelBase';
import { copyText, shareButton } from './send';
import type { GuestInvitePort } from './types';
import './controls';

/** The guest's side: an invite in, a reply out, then waiting for the host to use it. */
export class GuestInvitePanel extends PastePanelBase {
	static readonly tag = 'cp-guest-invite';

	declare port: GuestInvitePort;
	/** The invite, when the page was opened by its link. Otherwise it is asked for. */
	invite = '';

	private busy = false;
	private reply: { code: string; hostName: string } | null = null;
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

	protected get pasting(): boolean {
		return !this.busy;
	}

	protected fits(text: string): boolean {
		return this.port.fits(text);
	}

	protected take(text: string): void {
		void this.answer(text);
	}

	private async answer(text: string): Promise<void> {
		this.busy = true;
		this.say(this.t('Preparing your reply…'));
		try {
			const { code, hostName, joined } = await this.port.answer(text);
			this.reply = { code, hostName };
			this.say('');
			await joined;
		} catch (err) {
			if (this.over) return;
			this.busy = false;
			this.reply = null;
			this.say('');
			this.port.failed(err);
			return;
		}
		this.over = true;
		await this.close();
		this.port.joined();
	}

	private copy = async (text: string): Promise<void> => {
		if (await copyText(text)) this.say(this.t('Copied. Send it back to whoever invited you.'), 'good');
		else this.say(this.t('Could not copy. Select the text and copy it yourself.'), 'bad');
	};

	private renderAsk() {
		const t = this.t;
		return html`<cp-scroll
				><cp-list>
					<div class="cp-step">${t('Copy the invite link or code, then paste it here')}</div>
					${this.renderPaste(t('Paste and go on'))} ${this.renderStatus()}
				</cp-list></cp-scroll
			>
			<cp-btn class="cp-footer" name="cancel" @callback=${() => void this.close()}>${t('Cancel')}</cp-btn>`;
	}

	private renderReply({ code, hostName }: { code: string; hostName: string }) {
		const t = this.t;
		return html`<cp-scroll
				><cp-list>
					<div class="cp-step"><b>1</b>${t('Send this reply code back to {{who}}', { who: hostName })}</div>
					<div class="cp-code">${code}</div>
					<cp-row .loopCursor=${false}>
						<cp-btn name="copy" @callback=${() => void this.copy(code)}>${t('Copy reply code')}</cp-btn>
						${shareButton(t('Share'), code)}
					</cp-row>
					${this.renderStatus()}
					<div class="cp-step"><b>2</b>${t('Wait here. You go in as soon as they paste it.')}</div>
					<div class="cp-note">
						${t('Keep this page open. If nothing happens 30 seconds after they paste it, your networks block a direct connection: set a TURN server in Connection details, then ask for a new invite.')}
					</div>
				</cp-list></cp-scroll
			>
			<cp-btn class="cp-footer" name="cancel" @callback=${() => void this.close()}>${t('Cancel')}</cp-btn>`;
	}

	render() {
		return html`<div class="cp-title">${this.t('Join by invite')}</div>
			${this.reply ? this.renderReply(this.reply) : this.renderAsk()}`;
	}
}
register(GuestInvitePanel);
