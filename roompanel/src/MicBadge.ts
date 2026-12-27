import { ensureStyle } from './style';
// The one thing that must be true at a glance, for as long as you are in a room: **is my
// microphone open?**
//
// It is deliberately not a `DguElement`. It is not selectable, it is not in anybody's cursor
// chain, and it must be readable while a panel, a pause menu or a match is on top of it — so it
// is a `position:fixed` sibling of everything with `pointer-events:none`, in the manner of the
// existing dev overlays, rather than a widget some screen owns and forgets to draw.
//
// Emoji rather than an icon font: it has to render in a library that ships no assets, in a game
// whose fonts it has never seen.

import { loudness } from './voice/capture';

const MIC_ON = '🎤';
const MIC_OFF = '🔇';

export class MicBadge extends HTMLElement {
	static readonly tag = 'rp-micbadge';

	private readonly details = document.createElement('span');
	describe(text: string) {
		if (this.details.textContent !== text) this.details.textContent = text;
	}
	private bar: HTMLElement | undefined;
	private icon: HTMLElement | undefined;
	private lastOn: boolean | undefined;

	connectedCallback(): void {
		if (this.icon) return;
		ensureStyle();
		this.icon = document.createElement('span');
		const level = document.createElement('span');
		level.className = 'rp-level';
		this.bar = document.createElement('i');
		level.appendChild(this.bar);
		this.append(this.details, this.icon, level);
	}

	/**
	 * Called every rendered frame, so it does as little as possible: the icon only touches the DOM
	 * when the state actually flips, and the level is a transform on one element rather than a
	 * re-render of anything.
	 */
	update(on: boolean, level: number): void {
		if (!this.icon) return;
		if (on !== this.lastOn) {
			this.icon.textContent = on ? MIC_ON : MIC_OFF;
			this.lastOn = on;
		}
		const shown = on ? loudness(level) : 0;
		if (this.bar) this.bar.style.transform = `scaleX(${shown.toFixed(3)})`;
	}
}

if (!customElements.get(MicBadge.tag)) customElements.define(MicBadge.tag, MicBadge);
