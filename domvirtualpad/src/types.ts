import type { VirtualButtonName } from 'controlwrap';

export type Vec2 = { x: number; y: number };

/** Where a widget's origin is measured from, so a layout survives any screen size. */
export type Anchor =
	| 'top-left'
	| 'top-center'
	| 'top-right'
	| 'center-left'
	| 'center'
	| 'center-right'
	| 'bottom-left'
	| 'bottom-center'
	| 'bottom-right';

/**
 * How many directions the stick can output.
 *  - `'lr'` — left/right only; vertical movement is ignored entirely.
 *  - `'ud'` — up/down only.
 *  - `4`    — up/down/left/right. Best for menus.
 *  - `8`    — the 8 fighting-game directions.
 *  - `360`  — true analog: the raw angle *and* a real 0–1 magnitude.
 *
 * Everything except `360` is **digital**: there is no in-between, so the output is always
 * magnitude 1 the instant the dead zone is cleared (and the knob is drawn pinned to the rim).
 * Only `360` reports a partial distance, and it then behaves exactly like a physical analog
 * stick — a small push may be too weak to set `directionButton` / `mixedDpad`.
 */
export type AngleMode = 'lr' | 'ud' | 4 | 8 | 360;

/**
 * One circle of a hit shape. A shape of several circles is joined into their **convex hull**:
 * 1 circle = circle, 2 = pill, 3 = a triangle with round corners. You never write these by
 * hand — button shapes are generated from {@link PadLayout.combos}.
 */
export type HitCircle = { x: number; y: number; r: number };

type WidgetBase = {
	/** unique within a layout; how the demo's element picker and `getWidget()` address it */
	id: string;
	label: string;
	/** false = completely gone — not drawn, not hit-tested */
	visible: boolean;
	/** false = still drawn, but dimmed and inert (a different *look*, not a disappearance) */
	enabled: boolean;
};

/** Widgets you place yourself. (Shortcut buttons are placed by the wheel instead.) */
type Placed = {
	anchor: Anchor;
	/** px offset from the anchor point, +x right / +y down, before `PadLayout.scale` */
	offset: Vec2;
};

export type StickConfig = WidgetBase &
	Placed & {
		kind: 'stick';
		/** outer radius in px — the usable size of the wheel */
		radius: number;
		/** 0–0.5, as a fraction of `radius`. Inside it the finger counts as no direction.
		 *  In `'lr'`/`'ud'` mode it applies to that one axis only. */
		deadZone: number;
		/** 1–2, as a multiple of `radius`. Once dragging, the finger may slide this far out
		 *  before the drag is dropped. Only drawn while a drag is in progress. */
		dragRange: number;
		angleMode: AngleMode;
		/** re-centre the wheel under the finger on touch-down instead of staying put */
		floating: boolean;
	};

export type ButtonConfig = WidgetBase &
	Placed & {
		kind: 'button';
		/** the standard-gamepad button name injected into VirtualGamepadMaster */
		button: VirtualButtonName;
		/** radius in px */
		radius: number;
	};

/**
 * A shortcut button that reports an already-completed double tap of one direction
 * (controlwrap's `ButtonState.double`) the moment it is touched — the dash/step input of a
 * fighting game, without asking the player to actually tap twice on glass.
 *
 * It has nothing of its own to size or place: it always sits at its own direction from the
 * wheel (`up` directly above it, `left` directly left), at the one radius and clearance all
 * four share. Only `pointerdown` on it counts — sliding a finger in does nothing, holding it
 * does not re-fire — and it is hidden while the wheel is being dragged.
 */
export type DoubleTapConfig = WidgetBase & {
	kind: 'doubletap';
	dir: 'up' | 'down' | 'left' | 'right';
	/** also hold the direction down for as long as the button is held (dash-and-run) */
	hold: boolean;
	// size and clearance are shared by all four — see PadLayout.shortcutRadius / shortcutGap
};

/**
 * A button that raises a free-form `command` string for the one frame it is pressed, instead
 * of a gamepad button. Reaches controlwrap through `Input.command` — a channel a physical pad
 * has no equivalent for, which is exactly why a touch UI wants it.
 *
 * Like the shortcut buttons, only `pointerdown` counts: holding it does not re-fire.
 */
export type CommandConfig = WidgetBase &
	Placed & {
		kind: 'command';
		/** the string pushed into `Input.command`, e.g. `'super'` */
		command: string;
		radius: number;
	};

export type PadWidget = StickConfig | ButtonConfig | DoubleTapConfig | CommandConfig;

/** Two button ids that a single thumb is allowed to hold at once. */
export type ComboPair = [string, string];

export type PadLayout = {
	name: string;
	/** VirtualGamepadMaster local index (0–3 → ControllerId.VIRTUAL_1…4) */
	padIndex: number;
	/** multiplies every radius, offset and gap — one knob to resize the whole pad */
	scale: number;
	/** 0–1, applied to the whole overlay */
	opacity: number;

	/**
	 * Which buttons may be held together, e.g. `[['jump','dash'], ['dash','kick']]`.
	 *
	 * This is the *only* input needed for the grow-on-press behaviour: while a listed button
	 * is held, its hit area automatically sprouts a lobe toward each partner, far enough to
	 * bite into the partner's circle. A finger in that overlap ends up holding both. Move
	 * a button and every affected area redraws itself — nothing to maintain by hand.
	 */
	combos: ComboPair[];
	/** how much a held button's own circle grows (×radius, ~1.0–1.6) */
	comboGrow: number;
	/** how deep the lobe reaches into the partner's circle (0–1 of the partner's radius) */
	comboReach: number;

	/** radius of every double-tap shortcut button — one size for all four */
	shortcutRadius: number;
	/** clearance between the wheel's rim and every shortcut button — one gap for all four */
	shortcutGap: number;

	/**
	 * Turn a drag on empty screen into a per-frame `touchmove:<dx>,<dy>` command (a look
	 * stick, a camera pan, a swipe gesture). Ignored while any visible wheel is `floating`,
	 * because that wheel wants the same blank space.
	 */
	touchDragCommand: boolean;

	widgets: PadWidget[];
};

/** Emitted by VirtualPad so a demo/debug UI can show what the pad itself thinks it did. */
export type PadEvent =
	| { type: 'button'; id: string; button: VirtualButtonName; pressed: boolean; moveIn: boolean }
	| { type: 'double'; id: string; dir: 'up' | 'down' | 'left' | 'right' }
	| { type: 'command'; id: string; command: string }
	| { type: 'touchmove'; dx: number; dy: number }
	| { type: 'stick'; id: string; active: boolean; x: number; y: number; degree: number; distance: number };
