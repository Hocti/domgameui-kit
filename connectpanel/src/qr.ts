import { html } from 'domgameui';
import { encode } from 'uqr';

/** Dark on white with the quiet border a camera needs, whatever the panel around it looks like. */
export function qrCode(text: string) {
	const { data, size } = encode(text, { ecc: 'L', border: 4 });
	const path = data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ''))).join('');
	return html`<svg viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img">
		<path d=${path} fill="#000"></path>
	</svg>`;
}
