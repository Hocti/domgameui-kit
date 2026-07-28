import type { Anchor, AngleMode, HitCircle, Vec2 } from './types';

export const TAU = Math.PI * 2;

export function anchorPoint(anchor: Anchor, w: number, h: number): Vec2 {
	const [vy, vx] = anchor.split('-') as [string, string];
	const x = vx === 'left' ? 0 : vx === 'right' ? w : w / 2;
	const y = vy === 'top' ? 0 : vy === 'bottom' ? h : h / 2;
	// 'center' alone has no second half
	return { x: anchor === 'center' ? w / 2 : x, y: anchor === 'center' ? h / 2 : y };
}

export function dist(a: Vec2, b: Vec2): number {
	return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Quantise a screen-space angle (radians, atan2(dy,dx)) to one of the mode's directions. */
export function snapAngle(rad: number, mode: AngleMode): number {
	if (mode === 360) return rad;
	if (mode === 'lr') return Math.cos(rad) >= 0 ? 0 : Math.PI;
	if (mode === 'ud') return Math.sin(rad) >= 0 ? Math.PI / 2 : -Math.PI / 2;
	const step = TAU / mode;
	return Math.round(rad / step) * step;
}

export type StickResolve = {
	/** false = the finger is inside the dead zone, i.e. no direction at all */
	active: boolean;
	angle: number;
	/** always 1 for the digital modes — only 360 varies between 0 and 1 */
	magnitude: number;
};

const IDLE: StickResolve = { active: false, angle: 0, magnitude: 0 };

/**
 * Turn a finger offset from the wheel centre into a direction.
 *
 * `'lr'` / `'ud'` look at their own axis only, so dragging straight up in `'lr'` mode stays
 * neutral instead of flickering left/right on sub-pixel noise.
 */
export function resolveStick(dx: number, dy: number, radius: number, deadZone: number, mode: AngleMode): StickResolve {
	const dead = radius * deadZone;

	if (mode === 'lr') {
		if (Math.abs(dx) <= dead) return IDLE;
		return { active: true, angle: dx > 0 ? 0 : Math.PI, magnitude: 1 };
	}
	if (mode === 'ud') {
		if (Math.abs(dy) <= dead) return IDLE;
		return { active: true, angle: dy > 0 ? Math.PI / 2 : -Math.PI / 2, magnitude: 1 };
	}

	const d = Math.hypot(dx, dy);
	if (d <= dead) return IDLE;
	const raw = Math.atan2(dy, dx);
	if (mode === 360) {
		return { active: true, angle: raw, magnitude: Math.min(1, (d - dead) / Math.max(1, radius - dead)) };
	}
	return { active: true, angle: snapAngle(raw, mode), magnitude: 1 };
}

/** The direction ticks to draw for a mode (360 gets none — it has no steps to show). */
export function tickAngles(mode: AngleMode): number[] {
	if (mode === 360) return [];
	if (mode === 'lr') return [0, Math.PI];
	if (mode === 'ud') return [Math.PI / 2, -Math.PI / 2];
	return Array.from({ length: mode }, (_, i) => (i / mode) * TAU);
}

/** 0–359, with 0 = up and increasing clockwise — the same convention controlwrap reports. */
export function screenAngleToDegree(rad: number): number {
	let d = Math.round(((rad + Math.PI / 2) / Math.PI) * 180);
	d = ((d % 360) + 360) % 360;
	return d;
}

//convex hull of 1–3 circles=================================================

export type Hull = {
	/** circles that actually contribute (fully-contained ones are dropped) */
	circles: HitCircle[];
	/** hull polygon corners in traversal order — the flat sides between the arcs */
	polygon: Vec2[];
	/** ready-to-use SVG path data */
	path: string;
};

const onCircle = (c: HitCircle, a: number): Vec2 => ({ x: c.x + c.r * Math.cos(a), y: c.y + c.r * Math.sin(a) });
const fmt = (p: Vec2) => `${round(p.x)},${round(p.y)}`;
const round = (n: number) => Math.round(n * 100) / 100;

/**
 * Build the convex hull of up to a handful of circles: 1 → circle, 2 → pill,
 * 3 → triangle with round corners. Circles swallowed by a bigger one are dropped, so a
 * degenerate shape still renders as the sensible single circle.
 */
export function buildHull(input: HitCircle[]): Hull {
	const circles = dropContained(input);
	if (circles.length === 0) return { circles, polygon: [], path: '' };
	if (circles.length === 1) return { circles, polygon: [], path: circlePath(circles[0]) };

	const ordered = circles.length > 2 ? orderAroundCentroid(circles) : circles;
	const n = ordered.length;

	// normalAngle[i] = the outward normal shared by the tangent line from circle i to i+1;
	// both tangent points sit at that same angle on their own circle.
	const normalAngle: number[] = [];
	for (let i = 0; i < n; i++) {
		const a = ordered[i];
		const b = ordered[(i + 1) % n];
		const d = Math.hypot(b.x - a.x, b.y - a.y);
		const theta = Math.atan2(b.y - a.y, b.x - a.x);
		const phi = Math.acos(Math.min(1, Math.max(-1, (a.r - b.r) / d)));
		normalAngle[i] = theta - phi;
	}

	const polygon: Vec2[] = [];
	let path = '';
	for (let i = 0; i < n; i++) {
		const c = ordered[i];
		const from = normalAngle[(i - 1 + n) % n]; // tangent arriving onto this circle
		const to = normalAngle[i]; // tangent leaving it
		const start = onCircle(c, from);
		const end = onCircle(c, to);
		const sweep = ((to - from) % TAU + TAU) % TAU;
		path += i === 0 ? `M${fmt(start)}` : `L${fmt(start)}`;
		path += `A${round(c.r)},${round(c.r)} 0 ${sweep > Math.PI ? 1 : 0} 1 ${fmt(end)}`;
		polygon.push(start, end);
	}
	return { circles: ordered, polygon, path: path + 'Z' };
}

/** Exact point-in-hull: inside any circle, or inside the flat-sided polygon between them. */
export function hullContains(hull: Hull, p: Vec2): boolean {
	for (const c of hull.circles) {
		if ((p.x - c.x) ** 2 + (p.y - c.y) ** 2 <= c.r * c.r) return true;
	}
	return pointInConvexPolygon(hull.polygon, p);
}

function pointInConvexPolygon(poly: Vec2[], p: Vec2): boolean {
	if (poly.length < 3) return false;
	let sign = 0;
	for (let i = 0; i < poly.length; i++) {
		const a = poly[i];
		const b = poly[(i + 1) % poly.length];
		const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
		if (Math.abs(cross) < 1e-9) continue;
		const s = cross > 0 ? 1 : -1;
		if (sign === 0) sign = s;
		else if (s !== sign) return false;
	}
	return true;
}

function dropContained(input: HitCircle[]): HitCircle[] {
	const out: HitCircle[] = [];
	for (let i = 0; i < input.length; i++) {
		const a = input[i];
		if (a.r <= 0) continue;
		let swallowed = false;
		for (let j = 0; j < input.length; j++) {
			if (i === j) continue;
			const b = input[j];
			// tie-break on index so two identical circles don't eat each other
			if (b.r > a.r || (b.r === a.r && j < i)) {
				if (Math.hypot(a.x - b.x, a.y - b.y) + a.r <= b.r) {
					swallowed = true;
					break;
				}
			}
		}
		if (!swallowed) out.push(a);
	}
	return out;
}

function orderAroundCentroid(circles: HitCircle[]): HitCircle[] {
	const cx = circles.reduce((s, c) => s + c.x, 0) / circles.length;
	const cy = circles.reduce((s, c) => s + c.y, 0) / circles.length;
	return [...circles].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
}

export function circlePath(c: HitCircle): string {
	const l = { x: c.x - c.r, y: c.y };
	const r = { x: c.x + c.r, y: c.y };
	return `M${fmt(l)}A${round(c.r)},${round(c.r)} 0 1 1 ${fmt(r)}A${round(c.r)},${round(c.r)} 0 1 1 ${fmt(l)}Z`;
}
