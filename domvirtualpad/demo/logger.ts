// Frame-numbered input log + live status table.
// The log only writes a row when something actually changed, and every change that
// happened on the same frame shares one row — so the list reads like an input replay,
// not a per-frame dump.
import { html, render, type TemplateResult } from 'lit-html';
import type { ButtonState, Input } from 'controlwrap';
import type { VirtualPad } from '../src/index';

const DIRS = ['up', 'down', 'left', 'right'] as const;
const MAX_ROWS = 400;

type Change = { cls: string; text: string };

const EMPTY: ButtonState = { press: false, just: false, double: false, tap: false, pressFrame: 0 };

export class InputLogger {
	private logEl: HTMLElement;
	private statusEl: HTMLElement;
	private rows: TemplateResult[] = [];
	private prevButtons: Record<string, boolean> = {};
	private prevDirs: Record<string, boolean> = {};
	private prevNumpad = 5;
	private prevAnalog = '';
	private pinned = true;

	constructor(
		logEl: HTMLElement,
		statusEl: HTMLElement,
		private pad: VirtualPad
	) {
		this.logEl = logEl;
		this.statusEl = statusEl;
		// stop auto-scrolling once the user scrolls up to read something
		this.logEl.addEventListener('scroll', () => {
			this.pinned = this.logEl.scrollHeight - this.logEl.scrollTop - this.logEl.clientHeight < 24;
		});
	}

	clear(): void {
		this.rows = [];
		render(html``, this.logEl);
	}

	/** `notes` are pad-level facts controlwrap can't show, e.g. "this press was a move-in". */
	frame(frame: number, ip: Input | undefined, notes: string[] = []): void {
		if (ip) {
			const changes = this.diff(ip);
			for (const n of notes) changes.push({ cls: 'note', text: `⟨${n}⟩` });
			if (changes.length > 0) this.push(frame, changes);
		}
		this.renderStatus(ip);
	}

	//log================================================================

	private diff(ip: Input): Change[] {
		const out: Change[] = [];

		for (const name of Object.keys(ip.button ?? {}).sort()) {
			const bs = ip.button![name];
			const was = this.prevButtons[name] ?? false;
			if (bs.press !== was) out.push({ cls: bs.press ? 'on' : 'off', text: `${bs.press ? '+' : '−'}${name}` });
			// pressed and let go inside one frame — press never changed, but it did happen
			else if (bs.tap) out.push({ cls: 'on', text: `${name}↕tap` });
			if (bs.double) out.push({ cls: 'dbl', text: `${name}×2` });
			this.prevButtons[name] = bs.press;
		}

		for (const d of DIRS) {
			const bs = ip.directionButton?.[d] ?? EMPTY;
			const was = this.prevDirs[d] ?? false;
			if (bs.press !== was) out.push({ cls: 'dir', text: `${bs.press ? '+' : '−'}${d}` });
			else if (bs.tap) out.push({ cls: 'dir', text: `${d}↕tap` });
			if (bs.double) out.push({ cls: 'dbl', text: `${d}×2` });
			this.prevDirs[d] = bs.press;
		}

		const numpad = ip.mixedDpad?.numpad ?? 5;
		if (numpad !== this.prevNumpad) {
			out.push({ cls: 'dir', text: `numpad ${this.prevNumpad}→${numpad}` });
			this.prevNumpad = numpad;
		}

		// commands are one-frame by nature — no diffing, whatever arrived this frame is news
		for (const c of ip.command ?? []) {
			out.push({ cls: c.includes(':') ? 'an' : 'cmd', text: c });
		}

		if (ip.analog) {
			// quantised so a 360° drag logs its steps instead of one row per frame
			const deg = ip.analog.distance > 0 ? Math.round(ip.analog.degree) : -1;
			const dis = Math.round(ip.analog.distance * 20) / 20;
			const key = `${deg}/${dis}`;
			if (key !== this.prevAnalog) {
				out.push({ cls: 'an', text: deg < 0 ? 'analog –' : `analog ${deg}° ${dis.toFixed(2)}` });
				this.prevAnalog = key;
			}
		}

		return out;
	}

	private push(frame: number, changes: Change[]): void {
		this.rows.push(html`<div class="r">
			<span class="fr">#${frame}</span>
			<span class="ch">${changes.map((c) => html`<span class="${c.cls}">${c.text}</span>`)}</span>
		</div>`);
		if (this.rows.length > MAX_ROWS) this.rows = this.rows.slice(-MAX_ROWS);
		render(html`${this.rows}`, this.logEl);
		if (this.pinned) this.logEl.scrollTop = this.logEl.scrollHeight;
	}

	//status================================================================

	private renderStatus(ip: Input | undefined): void {
		const buttons = Object.keys(ip?.button ?? {}).sort();
		const widgets = this.pad.getLayout().widgets;

		render(
			html`
				<h3>game button（經 controlwrap mapping）</h3>
				<table>
					${headRow()}
					${buttons.map((n) => stateRow(n, ip!.button![n]))}
				</table>
				<h3>command（今 frame）<small>Input.command — 實體手掣冇呢條路</small></h3>
				<table>
					<tr>
						<td class="name">${ip?.command?.length ? ip.command.map((c) => html`<code>${c}</code> `) : '—'}</td>
					</tr>
				</table>
				<h3>direction</h3>
				<table>
					${headRow()}
					${DIRS.map((d) => stateRow(d, ip?.directionButton?.[d] ?? EMPTY))}
					<tr>
						<td class="name">mixedDpad</td>
						<td colspan="5">
							numpad ${ip?.mixedDpad?.numpad ?? 5}
							${ip?.analog ? html`· ${Math.round(ip.analog.degree)}° · ${ip.analog.distance.toFixed(2)}` : ''}
						</td>
					</tr>
				</table>
				<h3>touch（邊個 widget 而家俾手指按住）</h3>
				<table>
					<tr>
						<th>widget</th>
						<th>kind</th>
						<th>held</th>
						<th>狀態</th>
					</tr>
					${widgets.map((w) => {
						const held = this.pad.isHeld(w.id);
						return html`<tr class="${held ? 'held' : ''}">
							<td class="name">${w.label} <small>(${w.id})</small></td>
							<td>${w.kind}</td>
							<td class="${held ? 'y' : 'n'}">${held ? '●' : '·'}</td>
							<td>${!w.visible ? '消失' : !w.enabled ? 'disabled' : '正常'}</td>
						</tr>`;
					})}
				</table>
			`,
			this.statusEl
		);
	}
}

const headRow = () => html`<tr>
	<th>name</th>
	<th>press</th>
	<th>just</th>
	<th>double</th>
	<th>tap</th>
	<th>frame</th>
</tr>`;

const flag = (v: boolean, cls = 'y') => html`<td class="${v ? cls : 'n'}">${v ? '●' : '·'}</td>`;

const stateRow = (name: string, bs: ButtonState) => html`<tr>
	<td class="name">${name}</td>
	${flag(bs.press)} ${flag(bs.just)} ${flag(bs.double, 'd')} ${flag(bs.tap)}
	<td>${bs.pressFrame || ''}</td>
</tr>`;
