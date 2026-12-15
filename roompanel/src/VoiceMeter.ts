import { loudness } from './voice/capture';

/** How much of the last level is left a frame later: a voice swells at once and dies away softly. */
const DECAY = 0.86;
/** The ring's line when silent, and what the loudest voice adds to it, in units of its 24-wide box. */
const THIN = 1;
const SWELL = 6;

/** A ring whose line thickens with one player's voice. Decoration: nothing to select. */
export class VoiceMeter extends HTMLElement {
	static readonly tag = 'rp-meter';

	/** Whose voice. */
	peer = '';

	private ring: SVGCircleElement | null = null;
	private shown = -1;

	connectedCallback(): void {
		if (this.ring) return;
		this.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/></svg>';
		this.ring = this.querySelector('circle');
		this.update(0);
	}

	/** Called every rendered frame with the voice's level, 0…1. */
	update(level: number): void {
		const next = Math.max(loudness(level), this.shown * DECAY);
		const shown = next < 0.01 ? 0 : next;
		if (shown === this.shown || !this.ring) return;
		this.shown = shown;
		this.ring.style.strokeWidth = (THIN + SWELL * shown).toFixed(2);
		this.toggleAttribute('data-on', shown > 0);
	}
}

if (!customElements.get(VoiceMeter.tag)) customElements.define(VoiceMeter.tag, VoiceMeter);
