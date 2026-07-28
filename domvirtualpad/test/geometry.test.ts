import { describe, it, expect } from 'vitest';
import {
	anchorPoint,
	buildHull,
	hullContains,
	resolveStick,
	snapAngle,
	screenAngleToDegree,
	tickAngles,
	TAU,
} from '../src/geometry';

describe('anchorPoint', () => {
	it('resolves the nine anchors against a viewport', () => {
		expect(anchorPoint('top-left', 800, 400)).toEqual({ x: 0, y: 0 });
		expect(anchorPoint('bottom-right', 800, 400)).toEqual({ x: 800, y: 400 });
		expect(anchorPoint('center', 800, 400)).toEqual({ x: 400, y: 200 });
		expect(anchorPoint('bottom-center', 800, 400)).toEqual({ x: 400, y: 400 });
	});
});

describe('snapAngle', () => {
	it('quantises to the mode and leaves 360 alone', () => {
		const deg = (r: number) => Math.round((r / Math.PI) * 180);
		expect(deg(snapAngle(0.3, 4))).toBe(0); // 17° → right
		expect(deg(snapAngle(1.0, 4))).toBe(90); // 57° → down
		expect(deg(snapAngle(0.7, 8))).toBe(45);
		expect(deg(snapAngle(0.3, 'lr'))).toBe(0);
		expect(deg(snapAngle(2.5, 'lr'))).toBe(180);
		expect(deg(snapAngle(1.0, 'ud'))).toBe(90);
		expect(deg(snapAngle(-1.0, 'ud'))).toBe(-90);
		expect(snapAngle(0.1234, 360)).toBe(0.1234);
	});

	it('screen angle 0 reads as "up" being 270, matching controlwrap degrees', () => {
		expect(screenAngleToDegree(0)).toBe(90); // +x = right = 90
		expect(screenAngleToDegree(-Math.PI / 2)).toBe(0); // -y = up = 0
		expect(screenAngleToDegree(Math.PI / 2)).toBe(180); // +y = down
	});
});

describe('resolveStick', () => {
	const R = 100;
	const DEAD = 0.25; // 25px

	it('digital modes are all-or-nothing: magnitude is always 1 outside the dead zone', () => {
		for (const mode of [4, 8] as const) {
			expect(resolveStick(30, 0, R, DEAD, mode).magnitude).toBe(1);
			expect(resolveStick(95, 0, R, DEAD, mode).magnitude).toBe(1);
		}
		expect(resolveStick(30, 0, R, DEAD, 'lr').magnitude).toBe(1);
		expect(resolveStick(0, 30, R, DEAD, 'ud').magnitude).toBe(1);
	});

	it('only 360 reports a partial distance, ramped across the live band', () => {
		expect(resolveStick(25, 0, R, DEAD, 360).active).toBe(false); // exactly on the dead edge
		expect(resolveStick(100, 0, R, DEAD, 360).magnitude).toBeCloseTo(1);
		expect(resolveStick(62.5, 0, R, DEAD, 360).magnitude).toBeCloseTo(0.5);
	});

	it('lr ignores vertical movement entirely, so a straight-up drag stays neutral', () => {
		expect(resolveStick(0, -90, R, DEAD, 'lr').active).toBe(false);
		expect(resolveStick(10, -90, R, DEAD, 'lr').active).toBe(false); // dx still inside dead
		const r = resolveStick(40, -90, R, DEAD, 'lr');
		expect(r.active).toBe(true);
		expect(Math.round((r.angle / Math.PI) * 180)).toBe(0); // pure right, no vertical bleed
	});

	it('ud ignores horizontal movement the same way', () => {
		expect(resolveStick(-90, 0, R, DEAD, 'ud').active).toBe(false);
		const r = resolveStick(-90, -40, R, DEAD, 'ud');
		expect(Math.round((r.angle / Math.PI) * 180)).toBe(-90); // pure up
	});

	it('the dead zone blocks every mode', () => {
		for (const mode of ['lr', 'ud', 4, 8, 360] as const) {
			expect(resolveStick(5, 5, R, DEAD, mode).active).toBe(false);
		}
	});
});

describe('tickAngles', () => {
	it('draws one tick per direction, and none for free analog', () => {
		expect(tickAngles('lr')).toHaveLength(2);
		expect(tickAngles('ud')).toHaveLength(2);
		expect(tickAngles(4)).toHaveLength(4);
		expect(tickAngles(8)).toHaveLength(8);
		expect(tickAngles(360)).toHaveLength(0);
	});
});

describe('buildHull', () => {
	it('one circle keeps its own area and nothing more', () => {
		const h = buildHull([{ x: 0, y: 0, r: 10 }]);
		expect(h.circles).toHaveLength(1);
		expect(hullContains(h, { x: 9, y: 0 })).toBe(true);
		expect(hullContains(h, { x: 11, y: 0 })).toBe(false); // just outside
	});

	it('two circles join into a pill — the gap between them counts as inside', () => {
		const h = buildHull([
			{ x: 0, y: 0, r: 10 },
			{ x: 100, y: 0, r: 10 },
		]);
		expect(hullContains(h, { x: 50, y: 0 })).toBe(true); // in neither circle, inside the pill
		expect(hullContains(h, { x: 50, y: 9 })).toBe(true);
		expect(hullContains(h, { x: 50, y: 11 })).toBe(false); // above the pill
		expect(hullContains(h, { x: -11, y: 0 })).toBe(false); // past the round end
		expect(h.path.startsWith('M')).toBe(true);
		expect(h.path.endsWith('Z')).toBe(true);
	});

	it('a pill of unequal circles still holds its slanted sides', () => {
		const h = buildHull([
			{ x: 0, y: 0, r: 30 },
			{ x: 100, y: 0, r: 10 },
		]);
		expect(hullContains(h, { x: 50, y: 0 })).toBe(true);
		expect(hullContains(h, { x: 50, y: 19 })).toBe(true); // under the slanted tangent
		expect(hullContains(h, { x: 50, y: 25 })).toBe(false); // over it
	});

	it('three circles make a rounded triangle covering its middle', () => {
		const h = buildHull([
			{ x: 0, y: 0, r: 20 },
			{ x: 100, y: 0, r: 20 },
			{ x: 50, y: 80, r: 20 },
		]);
		expect(h.circles).toHaveLength(3);
		expect(h.polygon).toHaveLength(6);
		expect(hullContains(h, { x: 50, y: 27 })).toBe(true); // centroid
		expect(hullContains(h, { x: 50, y: -10 })).toBe(true); // on the top edge
		expect(hullContains(h, { x: 50, y: -25 })).toBe(false); // above it
		expect(hullContains(h, { x: 200, y: 0 })).toBe(false);
	});

	it('a circle swallowed by a bigger one is dropped instead of breaking the hull', () => {
		const h = buildHull([
			{ x: 0, y: 0, r: 50 },
			{ x: 5, y: 0, r: 10 },
		]);
		expect(h.circles).toHaveLength(1);
		expect(h.circles[0].r).toBe(50);
	});

	it('hits every direction around a pill of three, so no traversal side is inverted', () => {
		const h = buildHull([
			{ x: 0, y: 0, r: 25 },
			{ x: 90, y: 10, r: 18 },
			{ x: 40, y: 70, r: 22 },
		]);
		// walk a ring well outside the shape: nothing there may test as inside
		for (let i = 0; i < 32; i++) {
			const a = (i / 32) * TAU;
			const p = { x: 43 + Math.cos(a) * 200, y: 27 + Math.sin(a) * 200 };
			expect(hullContains(h, p)).toBe(false);
		}
		// every circle centre must be inside
		for (const c of h.circles) expect(hullContains(h, { x: c.x, y: c.y })).toBe(true);
	});
});
