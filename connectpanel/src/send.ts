import { html } from 'domgameui';

export function copyText(text: string): Promise<boolean> {
	return navigator.clipboard.writeText(text).then(
		() => true,
		() => false
	);
}

/** The system's own share sheet, where there is one: on a phone it leads straight to a chat. */
export function shareButton(label: string, text: string) {
	if (!('share' in navigator)) return '';
	return html`<cp-btn name="share" @callback=${() => void navigator.share({ text }).catch(() => {})}
		>${label}</cp-btn
	>`;
}
