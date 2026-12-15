// "Bob joined the room." Said over whatever is on screen and gone by itself: not selectable, in
// nobody's cursor chain, and never in the way of a press.
import { ensureStyle } from './style';

const SHOWN_MS = 4000;
const MOST = 4;

export class Toasts {
	private box: HTMLElement | undefined;
	private readonly timers = new Set<ReturnType<typeof setTimeout>>();

	say(text: string): void {
		ensureStyle();
		if (!this.box) {
			this.box = document.createElement('div');
			this.box.className = 'rp-toasts';
			this.box.setAttribute('role', 'status');
			document.body.appendChild(this.box);
		}
		const line = document.createElement('div');
		line.textContent = text;
		this.box.append(line);
		while (this.box.childElementCount > MOST) this.box.firstElementChild!.remove();
		const timer = setTimeout(() => {
			this.timers.delete(timer);
			line.remove();
		}, SHOWN_MS);
		this.timers.add(timer);
	}

	dispose(): void {
		for (const timer of this.timers) clearTimeout(timer);
		this.timers.clear();
		this.box?.remove();
		this.box = undefined;
	}
}
