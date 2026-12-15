import { UIMaster, html } from 'domgameui';
import { ConnectPanelBase } from './ConnectPanelBase';

/**
 * A panel that takes a text copied elsewhere. Nobody types such a text, so it has no input: a box
 * that shows what was pasted, and one button. Text of another kind is refused, and not shown.
 */
export abstract class PastePanelBase extends ConnectPanelBase {
	protected status: { text: string; tone: 'good' | 'bad' | '' } = { text: '', tone: '' };
	private pasted = '';

	/** Whether this text is the kind the panel asks for. */
	protected abstract fits(text: string): boolean;
	/** Act on it. Only called with a text that {@link fits}. */
	protected abstract take(text: string): void;
	/** False while there is nothing to paste, or the last text is still being acted on. */
	protected abstract get pasting(): boolean;

	connectedCallback(): void {
		super.connectedCallback();
		document.addEventListener('paste', this.onPaste);
	}

	disconnectedCallback(): void {
		document.removeEventListener('paste', this.onPaste);
		super.disconnectedCallback();
	}

	protected say(text: string, tone: 'good' | 'bad' | '' = ''): void {
		this.status = { text, tone };
		this.requestUpdate();
	}

	/** Forget what was pasted before. */
	protected clearPasted(): void {
		this.pasted = '';
	}

	private onPaste = (e: ClipboardEvent): void => {
		if (UIMaster.instance.activeRoot !== this || !this.pasting) return;
		e.preventDefault();
		this.offer(e.clipboardData?.getData('text/plain') ?? '');
	};

	private paste = async (): Promise<void> => {
		if (!this.pasting) return;
		const text = await navigator.clipboard.readText().catch(() => null);
		if (!this.isConnected || !this.pasting) return;
		if (text === null)
			this.say(this.t('The browser does not let the game read the clipboard. Allow it, or press Ctrl+V.'), 'bad');
		else this.offer(text);
	};

	private offer(text: string): void {
		const trimmed = text.trim();
		if (!this.fits(trimmed)) {
			this.pasted = '';
			this.say(this.t('What you copied is not in the right format. Copy the whole text and paste again.'), 'bad');
			return;
		}
		this.pasted = trimmed;
		this.say('');
		this.take(trimmed);
	}

	protected renderPaste(label: string) {
		return html`<div class="cp-code cp-pasted">${this.pasted}</div>
			<cp-btn name="paste" ?lock=${!this.pasting} @callback=${() => void this.paste()}>${label}</cp-btn>`;
	}

	protected renderStatus() {
		return html`<div class="cp-status ${this.status.tone}">${this.status.text}</div>`;
	}
}
