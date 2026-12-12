import { DguElement, register, html } from 'domgameui';
import { VirtualGamepadMaster, Dpad } from 'controlwrap';
import type { TemplateResult } from 'domgameui';
// child fragments must use lit-html's `svg` tag: a nested template built with `html`
// is parsed in the HTML namespace, so its <circle>/<path> would render nothing
import { svg, type SVGTemplateResult } from 'lit-html';
import {
	anchorPoint,
	buildHull,
	hullContains,
	resolveStick,
	screenAngleToDegree,
	tickAngles,
	type Hull,
} from './geometry';
import { PRESETS, clonePadLayout } from './presets';
import type {
	ButtonConfig,
	CommandConfig,
	DoubleTapConfig,
	HitCircle,
	PadEvent,
	PadLayout,
	PadWidget,
	StickConfig,
	Vec2,
} from './types';

type Dir = 'up' | 'down' | 'left' | 'right';

const DPAD: Record<Dir, Dpad> = { up: Dpad.up, down: Dpad.down, left: Dpad.left, right: Dpad.right };
const DIR_VEC: Record<Dir, Vec2> = {
	up: { x: 0, y: -1 },
	down: { x: 0, y: 1 },
	left: { x: -1, y: 0 },
	right: { x: 1, y: 0 },
};
const ARROW: Record<Dir, string> = { up: '↑↑', down: '↓↓', left: '↞', right: '↠' };

type PointerTrack = {
	/** the stick this finger is dragging, if any */
	stick?: string;
	/** a bare drag on empty screen, feeding the touchmove command */
	screenDrag?: Vec2;
	/** every button / shortcut widget this one finger currently holds */
	held: Set<string>;
};

/**
 * On-screen touch gamepad. Renders itself as an SVG overlay filling its parent and
 * injects into controlwrap's `VirtualGamepadMaster` — the game keeps reading
 * `cw.update()` and never learns a touch pad exists.
 *
 * Everything about the shape of the pad lives in {@link PadLayout}; the element holds no
 * hard-coded positions. Mount it inside a `position:relative` container:
 *
 * ```ts
 * const pad = new VirtualPad();
 * pad.setLayout(myLayout);
 * stage.appendChild(pad);
 * ```
 */
export class VirtualPad extends DguElement {
	static readonly tag = 'dvp-virtual-pad';

	private vm = VirtualGamepadMaster.getInstance();
	/**
	 * The pad index this element itself brought into being, if it did. An application that
	 * connected the pad for its own reasons (a touch player's controller, claimed before any pad is
	 * on screen) keeps it when this element goes; one this element made goes with it, or it would
	 * stay behind as a controller nobody can press.
	 */
	private ownedPad: number | undefined;
	private layout: PadLayout = clonePadLayout(PRESETS.action);
	private viewport: { w: number; h: number } = { w: 0, h: 0 };
	private ro: ResizeObserver | undefined;

	/** widgets currently down, and which finger owns each */
	private heldBy = new Map<string, number>();
	private pointers = new Map<number, PointerTrack>();

	/** live stick drag state (also drives the knob's drawn position) */
	private drag: { id: string; centre: Vec2; knob: Vec2; degree: number; distance: number } | undefined;

	/** optional firehose for debug UIs — see PadEvent */
	public onEvent: ((e: PadEvent) => void) | undefined;

	//lifecycle================================================================

	connectedCallback(): void {
		this.style.position = 'absolute';
		this.style.inset = '0';
		this.style.display = 'block';
		this.style.touchAction = 'none';
		this.style.userSelect = 'none';
		this.style.overflow = 'hidden';
		this.measure();
		this.ro = new ResizeObserver(() => {
			this.measure();
			this.requestUpdate();
		});
		this.ro.observe(this);
		this.claimPad(this.layout.padIndex);
		// the pad applies its own dead zone, so the master must not apply a second one
		this.vm.analogThreshold = 0;
		this.addEventListener('pointerdown', this.onDown);
		this.addEventListener('pointermove', this.onMove);
		this.addEventListener('pointerup', this.onUp);
		this.addEventListener('pointercancel', this.onUp);
		super.connectedCallback();
	}

	disconnectedCallback(): void {
		this.ro?.disconnect();
		this.ro = undefined;
		this.removeEventListener('pointerdown', this.onDown);
		this.removeEventListener('pointermove', this.onMove);
		this.removeEventListener('pointerup', this.onUp);
		this.removeEventListener('pointercancel', this.onUp);
		this.releaseAll();
		this.releasePad();
		super.disconnectedCallback();
	}

	private claimPad(index: number): void {
		if (this.ownedPad !== undefined && this.ownedPad !== index) this.releasePad();
		if (this.vm.connect(index)) this.ownedPad = index;
	}

	private releasePad(): void {
		if (this.ownedPad === undefined) return;
		this.vm.disconnect(this.ownedPad);
		this.ownedPad = undefined;
	}

	show(): void {
		this.style.display = 'block';
		this.requestUpdate();
	}

	hide(): void {
		this.style.display = 'none';
		this.releaseAll();
	}

	private measure(): void {
		const r = this.getBoundingClientRect();
		this.viewport = { w: Math.max(1, r.width), h: Math.max(1, r.height) };
	}

	//public api================================================================

	setLayout(layout: PadLayout): void {
		this.releaseAll();
		this.layout = layout;
		if (this.isConnected) this.claimPad(layout.padIndex);
		this.requestUpdate();
	}

	getLayout(): PadLayout {
		return this.layout;
	}

	getWidget(id: string): PadWidget | undefined {
		return this.layout.widgets.find((w) => w.id === id);
	}

	/** Call after mutating the layout object in place, to redraw. */
	refresh(): void {
		this.measure();
		this.requestUpdate();
	}

	/** Drop every injected input (stuck-key insurance when hiding the pad). */
	releaseAll(): void {
		this.heldBy.clear();
		this.pointers.clear();
		this.drag = undefined;
		this.vm.releaseAll(this.layout.padIndex);
		this.requestUpdate();
	}

	/** Is this widget being held right now? (drives the live-status table in the demo.) */
	isHeld(id: string): boolean {
		return this.heldBy.has(id);
	}

	get stickDragging(): boolean {
		return this.drag !== undefined;
	}

	/** Buttons that may be held together with this one — see {@link PadLayout.combos}. */
	partnersOf(id: string): string[] {
		const out: string[] = [];
		for (const [a, b] of this.layout.combos) {
			if (a === id) out.push(b);
			else if (b === id) out.push(a);
		}
		return out;
	}

	arePartners(a: string, b: string): boolean {
		return this.layout.combos.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
	}

	//geometry================================================================

	private stickWidget(): StickConfig | undefined {
		return this.layout.widgets.find((w) => w.kind === 'stick') as StickConfig | undefined;
	}

	private originOf(w: PadWidget): Vec2 {
		if (w.kind === 'doubletap') return this.doubleTapOrigin(w);
		const a = anchorPoint(w.anchor, this.viewport.w, this.viewport.h);
		const s = this.layout.scale;
		return { x: a.x + w.offset.x * s, y: a.y + w.offset.y * s };
	}

	/**
	 * A shortcut button has no position of its own: it sits at its own direction from the
	 * wheel, `gap` px clear of the rim. Move or resize the wheel and it follows.
	 */
	private doubleTapOrigin(w: DoubleTapConfig): Vec2 {
		const st = this.stickWidget();
		if (!st) return { x: 0, y: 0 };
		const l = this.layout;
		const c = this.originOf(st); // resting centre — these hide while dragging anyway
		const u = DIR_VEC[w.dir];
		const d = (st.radius + l.shortcutGap + l.shortcutRadius) * l.scale;
		return { x: c.x + u.x * d, y: c.y + u.y * d };
	}

	/** Shortcut buttons share one radius; everything else carries its own. */
	private radiusOf(w: PadWidget): number {
		return (w.kind === 'doubletap' ? this.layout.shortcutRadius : w.radius) * this.layout.scale;
	}

	/** Where the wheel is actually centred — a floating stick follows the touch-down point. */
	private stickCentre(cfg: StickConfig): Vec2 {
		if (this.drag?.id === cfg.id) return this.drag.centre;
		return this.originOf(cfg);
	}

	/**
	 * The hit shape of a held button, generated from {@link PadLayout.combos}: its own circle
	 * grown a little, plus one lobe reaching toward each partner, far enough to bite into the
	 * partner's circle. That bite *is* the two-button region — nothing is authored by hand, so
	 * moving either button redraws both areas.
	 */
	private comboShape(w: ButtonConfig): HitCircle[] {
		const s = this.layout.scale;
		const o = this.originOf(w);
		const r = w.radius * s;
		const circles: HitCircle[] = [{ x: o.x, y: o.y, r: r * this.layout.comboGrow }];

		for (const id of this.partnersOf(w.id)) {
			const t = this.getWidget(id);
			if (!t || t.kind !== 'button' || !t.visible || !t.enabled) continue;
			const tc = this.originOf(t);
			const tr = t.radius * s;
			const dx = tc.x - o.x;
			const dy = tc.y - o.y;
			const D = Math.hypot(dx, dy);
			if (D < 1) continue;
			const lobeR = r * 0.62;
			// the lobe's far edge should end up this deep inside the partner's circle
			const far = D - tr + tr * this.layout.comboReach;
			const cd = Math.max(0, far - lobeR);
			circles.push({ x: o.x + (dx / D) * cd, y: o.y + (dy / D) * cd, r: lobeR });
		}
		return circles;
	}

	private shapeOf(w: PadWidget): Hull {
		if (w.kind === 'button' && this.heldBy.has(w.id)) return buildHull(this.comboShape(w));
		const o = w.kind === 'stick' ? this.stickCentre(w) : this.originOf(w);
		return buildHull([{ x: o.x, y: o.y, r: this.radiusOf(w) }]);
	}

	/**
	 * A bare drag on empty screen only becomes a command when no wheel wants that space —
	 * a floating wheel re-centres wherever it is touched, so the two cannot coexist.
	 */
	private canScreenDrag(): boolean {
		if (!this.layout.touchDragCommand) return false;
		return !this.layout.widgets.some((w) => w.kind === 'stick' && w.visible && w.enabled && w.floating);
	}

	private live(kind: PadWidget['kind']): PadWidget[] {
		return this.layout.widgets.filter((w) => w.kind === kind && w.visible && w.enabled && !this.hiddenNow(w));
	}

	/** Shortcut buttons get out of the way while the wheel is in use (and need one to exist). */
	private hiddenNow(w: PadWidget): boolean {
		return w.kind === 'doubletap' && (this.stickDragging || !this.stickWidget());
	}

	//pointer================================================================

	private toLocal(e: PointerEvent): Vec2 {
		const r = this.getBoundingClientRect();
		return { x: e.clientX - r.left, y: e.clientY - r.top };
	}

	private onDown = (e: PointerEvent): void => {
		const p = this.toLocal(e);
		const track: PointerTrack = { held: new Set() };

		// 1. double-tap shortcuts — touch-down only, and never while the wheel is dragging
		for (const w of this.live('doubletap') as DoubleTapConfig[]) {
			if (hullContains(this.shapeOf(w), p) && !this.heldBy.has(w.id)) {
				this.pressDoubleTap(w, e.pointerId);
				track.held.add(w.id);
				break;
			}
		}

		// 2. the wheel
		if (track.held.size === 0) {
			for (const w of this.live('stick') as StickConfig[]) {
				if (hullContains(this.shapeOf(w), p)) {
					// a floating wheel re-centres under the finger; a fixed one stays put
					const centre = w.floating ? p : this.originOf(w);
					this.drag = { id: w.id, centre, knob: p, degree: 0, distance: 0 };
					track.stick = w.id;
					this.updateStick(w, p);
					break;
				}
			}
		}

		// 3. command buttons — touch-down only, same as the shortcuts
		if (track.held.size === 0 && !track.stick) {
			for (const w of this.live('command') as CommandConfig[]) {
				if (hullContains(this.shapeOf(w), p) && !this.heldBy.has(w.id)) {
					this.pressCommand(w, e.pointerId);
					track.held.add(w.id);
					break;
				}
			}
		}

		// 4. buttons — a touch-down inside more than one shape presses all of them
		if (track.held.size === 0 && !track.stick) {
			for (const w of this.live('button') as ButtonConfig[]) {
				if (!this.heldBy.has(w.id) && hullContains(this.shapeOf(w), p)) {
					this.pressButton(w, e.pointerId, false);
					track.held.add(w.id);
				}
			}
		}

		// 5. nothing under the finger — claim it as a screen drag, if that is switched on
		if (track.held.size === 0 && !track.stick && this.canScreenDrag()) {
			track.screenDrag = { ...p };
		}

		if (track.stick || track.screenDrag || track.held.size > 0) {
			this.pointers.set(e.pointerId, track);
			// a pointer can already be gone (or be synthetic) by the time we get here
			try {
				this.setPointerCapture(e.pointerId);
			} catch {
				/* capture is an optimisation, not a requirement */
			}
			e.preventDefault();
			this.requestUpdate();
		}
	};

	private onMove = (e: PointerEvent): void => {
		const track = this.pointers.get(e.pointerId);
		if (!track) return;
		const p = this.toLocal(e);

		if (track.stick) {
			const w = this.getWidget(track.stick);
			if (w?.kind === 'stick') this.updateStick(w, p, e.pointerId);
			this.requestUpdate();
			return;
		}

		if (track.screenDrag) {
			const dx = p.x - track.screenDrag.x;
			const dy = p.y - track.screenDrag.y;
			track.screenDrag = { ...p };
			// the master sums these and emits one touchmove command per frame
			this.vm.setVectorCommand('touchmove', dx, dy, this.layout.padIndex);
			this.onEvent?.({ type: 'touchmove', dx, dy });
			return;
		}

		// leaving a held button's shape always releases it
		for (const id of [...track.held]) {
			const w = this.getWidget(id);
			if (!w) continue;
			if (w.kind === 'doubletap') continue; // shortcuts stay down until the finger lifts
			if (!hullContains(this.shapeOf(w), p)) {
				this.releaseWidget(w, e.pointerId);
				track.held.delete(id);
			}
		}

		// move-in is normally ignored. The exception is a finger already holding a button
		// sliding into a declared combo partner — the overlap the grown shape opened up.
		if (track.held.size > 0) {
			for (const w of this.live('button') as ButtonConfig[]) {
				if (track.held.has(w.id) || this.heldBy.has(w.id)) continue;
				if (![...track.held].some((h) => this.arePartners(h, w.id))) continue;
				if (hullContains(this.shapeOf(w), p)) {
					this.pressButton(w, e.pointerId, true);
					track.held.add(w.id);
				}
			}
		}

		if (track.held.size === 0) this.pointers.delete(e.pointerId);
		this.requestUpdate();
	};

	private onUp = (e: PointerEvent): void => {
		const track = this.pointers.get(e.pointerId);
		if (!track) return;
		if (track.stick) this.endDrag(track.stick);
		for (const id of track.held) {
			const w = this.getWidget(id);
			if (w) this.releaseWidget(w, e.pointerId);
		}
		this.pointers.delete(e.pointerId);
		try {
			if (this.hasPointerCapture(e.pointerId)) this.releasePointerCapture(e.pointerId);
		} catch {
			/* already released */
		}
		this.requestUpdate();
	};

	//input injection================================================================

	private pressButton(w: ButtonConfig, pointerId: number, moveIn: boolean): void {
		this.heldBy.set(w.id, pointerId);
		this.vm.setButton(w.button, true, this.layout.padIndex);
		this.onEvent?.({ type: 'button', id: w.id, button: w.button, pressed: true, moveIn });
	}

	private pressDoubleTap(w: DoubleTapConfig, pointerId: number): void {
		this.heldBy.set(w.id, pointerId);
		this.vm.doubleDpad(DPAD[w.dir], this.layout.padIndex);
		if (w.hold) this.vm.setDpad(DPAD[w.dir], true, this.layout.padIndex);
		this.onEvent?.({ type: 'double', id: w.id, dir: w.dir });
	}

	private pressCommand(w: CommandConfig, pointerId: number): void {
		this.heldBy.set(w.id, pointerId);
		this.vm.pushCommand(w.command, this.layout.padIndex);
		this.onEvent?.({ type: 'command', id: w.id, command: w.command });
	}

	private releaseWidget(w: PadWidget, pointerId: number): void {
		if (this.heldBy.get(w.id) !== pointerId) return;
		this.heldBy.delete(w.id);
		if (w.kind === 'button') {
			this.vm.setButton(w.button, false, this.layout.padIndex);
			this.onEvent?.({ type: 'button', id: w.id, button: w.button, pressed: false, moveIn: false });
		} else if (w.kind === 'doubletap' && w.hold) {
			this.vm.setDpad(DPAD[w.dir], false, this.layout.padIndex);
		}
	}

	private updateStick(cfg: StickConfig, p: Vec2, pointerId?: number): void {
		if (!this.drag || this.drag.id !== cfg.id) return;
		const R = cfg.radius * this.layout.scale;
		const c = this.drag.centre;
		const dx = p.x - c.x;
		const dy = p.y - c.y;
		const d = Math.hypot(dx, dy);

		// slid too far past the wheel → the drag is over
		if (d > R * cfg.dragRange) {
			this.endDrag(cfg.id);
			if (pointerId !== undefined) this.pointers.delete(pointerId);
			return;
		}

		const res = resolveStick(dx, dy, R, cfg.deadZone, cfg.angleMode);
		if (!res.active) {
			// no direction — show the knob where the finger actually is
			const kd = Math.min(d, R);
			this.drag.knob = d < 1 ? { ...c } : { x: c.x + (dx / d) * kd, y: c.y + (dy / d) * kd };
			this.drag.degree = 0;
			this.drag.distance = 0;
			this.vm.setDirection(0, 0, this.layout.padIndex);
			this.onEvent?.({ type: 'stick', id: cfg.id, active: true, x: 0, y: 0, degree: 0, distance: 0 });
			return;
		}

		const x = Math.cos(res.angle) * res.magnitude;
		const y = Math.sin(res.angle) * res.magnitude;
		// digital modes have no in-between, so the knob pins to the rim rather than pretending
		// to show a distance; only 360 tracks how far the finger actually pushed
		const knobR = cfg.angleMode === 360 ? Math.min(d, R) : R;
		this.drag.knob = { x: c.x + Math.cos(res.angle) * knobR, y: c.y + Math.sin(res.angle) * knobR };
		this.drag.degree = screenAngleToDegree(res.angle);
		this.drag.distance = Math.round(res.magnitude * 100) / 100;
		this.vm.setDirection(x, y, this.layout.padIndex);
		this.onEvent?.({
			type: 'stick',
			id: cfg.id,
			active: true,
			x: Math.round(x * 1000) / 1000,
			y: Math.round(y * 1000) / 1000,
			degree: this.drag.degree,
			distance: this.drag.distance,
		});
	}

	private endDrag(id: string): void {
		if (this.drag?.id !== id) return;
		this.drag = undefined;
		this.vm.setDirection(0, 0, this.layout.padIndex);
		this.onEvent?.({ type: 'stick', id, active: false, x: 0, y: 0, degree: 0, distance: 0 });
	}

	//render================================================================

	protected render(): TemplateResult {
		const { w, h } = this.viewport;
		const body = this.layout.widgets.filter((x) => x.visible && !this.hiddenNow(x)).map((x) => this.drawWidget(x));
		return html`<svg
			viewBox="0 0 ${w} ${h}"
			width="${w}"
			height="${h}"
			style="position:absolute;inset:0;width:100%;height:100%;opacity:${this.layout.opacity}"
		>
			${body}
		</svg>`;
	}

	/**
	 * Font size for a label. A glyph or two ("跳", "☰", "OK") gets the roomy 0.62×r; a
	 * word-length label ("speed down") is shrunk until it fits across the circle instead of
	 * spilling out of it — a button's text is the label the host app chose, not our problem
	 * to keep short.
	 */
	private labelSize(label: string, r: number): number {
		return Math.round(Math.min(r * 0.62, (r * 3.27) / Math.max(1, label.length)));
	}

	private drawWidget(w: PadWidget): SVGTemplateResult {
		if (w.kind === 'stick') return this.drawStick(w);
		if (w.kind === 'doubletap') return this.drawDoubleTap(w);
		if (w.kind === 'command') return this.drawCommand(w);
		return this.drawButton(w);
	}

	private drawCommand(w: CommandConfig): SVGTemplateResult {
		const held = this.heldBy.has(w.id);
		const o = this.originOf(w);
		const r = this.radiusOf(w);
		return svg`<g>
			<circle
				cx="${o.x}"
				cy="${o.y}"
				r="${r}"
				fill="${w.enabled ? (held ? 'rgba(200,150,255,.42)' : 'rgba(200,150,255,.14)') : 'rgba(120,120,120,.10)'}"
				stroke="${w.enabled ? (held ? '#d6b4ff' : 'rgba(200,150,255,.65)') : 'rgba(255,255,255,.22)'}"
				stroke-width="2.5"
				stroke-dasharray="${w.enabled ? '' : '6 5'}"
			/>
			<text
				x="${o.x}"
				y="${o.y}"
				text-anchor="middle"
				dominant-baseline="central"
				font-size="${Math.min(this.labelSize(w.label, r), Math.round(r * 0.5))}"
				fill="${w.enabled ? '#fff' : 'rgba(255,255,255,.35)'}"
				style="pointer-events:none;font-family:system-ui,sans-serif"
			>
				${w.label}
			</text>
		</g>`;
	}

	private drawButton(w: ButtonConfig): SVGTemplateResult {
		const held = this.heldBy.has(w.id);
		const o = this.originOf(w);
		const hull = this.shapeOf(w);
		return svg`<g>
			<path
				d="${hull.path}"
				fill="${w.enabled ? (held ? 'rgba(120,220,255,.34)' : 'rgba(255,255,255,.14)') : 'rgba(120,120,120,.10)'}"
				stroke="${w.enabled ? (held ? '#8fe3ff' : 'rgba(255,255,255,.65)') : 'rgba(255,255,255,.22)'}"
				stroke-width="2.5"
				stroke-dasharray="${w.enabled ? '' : '6 5'}"
			/>
			<text
				x="${o.x}"
				y="${o.y}"
				text-anchor="middle"
				dominant-baseline="central"
				font-size="${this.labelSize(w.label, this.radiusOf(w))}"
				fill="${w.enabled ? '#fff' : 'rgba(255,255,255,.35)'}"
				style="pointer-events:none;font-family:system-ui,sans-serif"
			>
				${w.label}
			</text>
		</g>`;
	}

	private drawDoubleTap(w: DoubleTapConfig): SVGTemplateResult {
		const held = this.heldBy.has(w.id);
		const o = this.originOf(w);
		const r = this.radiusOf(w);
		return svg`<g>
			<circle
				cx="${o.x}"
				cy="${o.y}"
				r="${r}"
				fill="${w.enabled ? (held ? 'rgba(255,200,90,.38)' : 'rgba(255,255,255,.10)') : 'rgba(120,120,120,.08)'}"
				stroke="${w.enabled ? (held ? '#ffd070' : 'rgba(255,255,255,.5)') : 'rgba(255,255,255,.2)'}"
				stroke-width="2"
				stroke-dasharray="${w.enabled ? '' : '5 4'}"
			/>
			<text
				x="${o.x}"
				y="${o.y}"
				text-anchor="middle"
				dominant-baseline="central"
				font-size="${Math.round(r * 0.8)}"
				fill="${w.enabled ? '#fff' : 'rgba(255,255,255,.35)'}"
				style="pointer-events:none;font-family:system-ui,sans-serif"
			>
				${ARROW[w.dir]}
			</text>
		</g>`;
	}

	private drawStick(w: StickConfig): SVGTemplateResult {
		const s = this.layout.scale;
		const c = this.stickCentre(w);
		const R = w.radius * s;
		const dragging = this.drag?.id === w.id;
		const knob = dragging ? this.drag!.knob : c;
		const on = w.enabled;

		// tick marks so the chosen angleMode is visible at a glance (360 gets none)
		const ticks = on
			? tickAngles(w.angleMode).map((a) => {
					const i0 = R * w.deadZone;
					return svg`<line
						x1="${c.x + Math.cos(a) * i0}"
						y1="${c.y + Math.sin(a) * i0}"
						x2="${c.x + Math.cos(a) * R}"
						y2="${c.y + Math.sin(a) * R}"
						stroke="rgba(255,255,255,.18)"
						stroke-width="1"
					/>`;
				})
			: [];

		// the drag-range ring is only meaningful mid-drag, so it only shows then
		const range = dragging
			? svg`<circle
					cx="${c.x}"
					cy="${c.y}"
					r="${R * w.dragRange}"
					fill="none"
					stroke="rgba(143,227,255,.35)"
					stroke-width="1.5"
					stroke-dasharray="3 7"
				/>`
			: '';

		return svg`<g>
			${range}
			<circle
				cx="${c.x}"
				cy="${c.y}"
				r="${R}"
				fill="${on ? 'rgba(255,255,255,.10)' : 'rgba(120,120,120,.08)'}"
				stroke="${on ? 'rgba(255,255,255,.6)' : 'rgba(255,255,255,.2)'}"
				stroke-width="2.5"
				stroke-dasharray="${on ? '' : '6 5'}"
			/>
			${ticks}
			<circle
				cx="${c.x}"
				cy="${c.y}"
				r="${R * w.deadZone}"
				fill="none"
				stroke="${on ? 'rgba(255,255,255,.35)' : 'rgba(255,255,255,.15)'}"
				stroke-width="1.5"
				stroke-dasharray="4 4"
			/>
			<circle
				cx="${knob.x}"
				cy="${knob.y}"
				r="${R * 0.34}"
				fill="${dragging ? 'rgba(120,220,255,.55)' : 'rgba(255,255,255,.22)'}"
				stroke="${dragging ? '#8fe3ff' : 'rgba(255,255,255,.7)'}"
				stroke-width="2.5"
			/>
		</g>`;
	}
}

register(VirtualPad);
