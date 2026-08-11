// The four concrete widgets this panel is built from.
//
// domgameui ships every control as an *abstract* base — deliberately, because a game's buttons
// should look like that game's buttons. A shared panel cannot take that offer: it is mounted into
// games whose design systems it has never seen, and one that expected the host to supply four
// styled subclasses before it would render is not a panel you can drop in. So these are plain,
// unopinionated, and themed entirely through the `--rp-*` custom properties in style.ts — a game
// that wants them to match its own look sets six colours, not six classes.
//
// They exist only for this panel. Nothing here is exported as a general-purpose widget.

import { DguButton, DguCheckBox, DguRangeSlider, DguListContainer, DguHoriContainer, register, html } from 'domgameui';

/** A row of the roster or of the tuning block: horizontal cursor movement between its controls. */
export class RpRow extends DguHoriContainer {
	static readonly tag = 'rp-row';
	render() {
		return html`${this.content}`;
	}
}
register(RpRow);

/** The vertical spine of the panel — rows, then the host block, then the actions. */
export class RpList extends DguListContainer {
	static readonly tag = 'rp-list';
	render() {
		return html`${this.content}`;
	}
}
register(RpList);

export class RpBtn extends DguButton {
	static readonly tag = 'rp-btn';
	/** Draw the button as pressed-in without it being the cursor's — a mic that is *on*. */
	declare on: boolean;
	static observedAttributes = [...DguButton.observedAttributes, 'on'];
	static attributeTypes = { ...DguButton.attributeTypes, on: 'boolean' as const };

	render() {
		return html`<button type="button" class=${this.on ? 'rp-on' : ''} title=${this.help || ''}>
			${this.label ?? ''}${this.content}
		</button>`;
	}
}
register(RpBtn);

export class RpCheck extends DguCheckBox {
	static readonly tag = 'rp-check';
	render() {
		return html`<label
			><span class="rp-box ${this.value ? 'on' : ''}">${this.value ? '✓' : ''}</span
			><span>${this.label ?? ''}${this.content}</span></label
		>`;
	}
}
register(RpCheck);

export class RpRange extends DguRangeSlider {
	static readonly tag = 'rp-range';
	render() {
		const pct = ((this.value - this.min) / (this.max - this.min || 1)) * 100;
		return html`<span class="rp-label">${this.label ?? ''}</span>
			<span class="rp-track"><span class="rp-fill" style="width:${pct}%"></span></span>
			<span class="rp-num">${this.value}</span>`;
	}
}
register(RpRange);
