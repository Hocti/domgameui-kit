# domvirtualpad

An on-screen touch gamepad for [controlwrap](https://github.com/Hocti/domgameui-controlwrap). It renders
itself as an SVG overlay and injects into `VirtualGamepadMaster`, so **the game keeps reading
`cw.update()` and never learns a touch pad exists**.

controlwrap deliberately ships no UI. This package is that UI.

```bash
npm install domvirtualpad controlwrap domgameui
```

## Use

```ts
import { ControlWrap } from 'controlwrap';
import { VirtualPad, PRESETS, clonePadLayout } from 'domvirtualpad';

const cw = ControlWrap.getInstance();
cw.wrappedInit({ requirement, defaultGamePadmapping, defaultKeyboardmappings, virtual: true });

const pad = new VirtualPad();
pad.setLayout(clonePadLayout(PRESETS.action));
stage.appendChild(pad); // stage must be position:relative — the pad fills it
```

The pad has no hard-coded positions: everything is a `PadLayout` object you own, edit and
serialise. `PRESETS` (`action` / `fighting` / `menu` / `sidescroll`) are only starting points.

Run `pnpm dev` for a demo with a live layout editor, a frame-numbered input log and a
live status table. Its **淨睇 pad** checkbox strips everything but the pad (and goes native
fullscreen where the browser allows), which is how you actually try a layout on a phone; the
log keeps recording underneath and is all there when you switch back.

## Layout

A layout is a `scale`, an `opacity`, the `combos` list, the shared shortcut sizing
(`shortcutRadius` / `shortcutGap`), the `touchDragCommand` switch and a list of widgets. Every widget
carries `visible` (gone entirely — not even hit-tested) and `enabled` (still drawn, dimmed,
inert). Sticks and buttons are placed by one of nine screen anchors plus a px offset, so a
layout survives any screen size; shortcut buttons are placed by the wheel instead.

### `stick` — the direction wheel

| field | meaning |
| --- | --- |
| `radius` | usable radius in px |
| `deadZone` | 0–0.5 of `radius`; a finger inside it means *no direction* |
| `dragRange` | 1–2 × `radius`; once dragging, how far past the wheel the finger may slide before the drag is dropped |
| `angleMode` | `'lr'` · `'ud'` (one axis only) · `4` (menus) · `8` (fighting) · `360` |
| `floating` | re-centre the wheel under the finger on touch-down |

Everything except `360` is **digital** — there is no in-between, so the output is always
magnitude 1 once the dead zone is cleared, and the knob is drawn pinned to the rim rather than
pretending to show a distance it doesn't have. Only `360` reports a real 0–1 distance, and it
then behaves exactly like a physical analog stick: a gentle push may be too weak to set
`directionButton`.

`'lr'` and `'ud'` look at their own axis only, so dragging straight up in `'lr'` mode stays
neutral instead of flickering left/right on sub-pixel noise. The drag-range ring is only drawn
while a drag is actually in progress.

### `button` — a face button

`button` is the standard-gamepad name injected into controlwrap (`a`, `b`, `x`, …), so your
existing gamepad mapping applies unchanged.

A button has no hand-drawn hit shape. You declare *which buttons may be held together* in
`PadLayout.combos`, and the grow-on-press area is generated from that:

```ts
combos: [['jump', 'dash'], ['dash', 'kick']]
```

While a listed button is held, its own circle grows by `comboGrow` and sprouts one lobe toward
each partner, reaching `comboReach` deep into the partner's circle. The circles are joined by
their convex hull — 1 circle = circle, 2 = pill, 3 = triangle with round corners. **Move a
button and every affected area redraws itself**; there is nothing to maintain by hand.

That bite into the partner is what makes two-button presses possible with one thumb:

- touch-down inside a shape presses it (inside several shapes presses all of them);
- **move-in is normally ignored** — except for a finger already holding a button sliding into a
  declared combo partner, i.e. exactly the overlap the grown shape opened up;
- moving out of a shape always releases it.

### `command` — a button that raises a string, not a gamepad button

```ts
{ kind: 'command', id: 'super', label: 'super', command: 'super', radius: 30, ... }
```

On touch-down it pushes its `command` into that frame's `Input.command`. A physical gamepad has
no such channel, which is exactly the point: a touch UI can offer things the hardware never had
a button for. Holding it does not re-fire.

### `doubletap` — a "double-tapped direction" shortcut

One touch reports an already-completed double tap of a direction (controlwrap's
`ButtonState.double`) — the dash input of a fighting game, without asking a player to tap twice on
glass. Only touch-down counts; sliding in does nothing and holding does not re-fire. With
`hold: true` the direction also stays pressed while held (dash-and-run). These widgets hide
themselves while the wheel is being dragged.

There is nothing per-button to size or place: all four share `PadLayout.shortcutRadius` and
`shortcutGap` (the clearance from the wheel's rim), and the wheel decides where they go.

This is one of the things that needed a controlwrap change: `VirtualGamepadMaster.doubleDpad()`
/ `doubleButton()` raise `double` for one flush without a real tap-tap history.

### Screen drag to a `touchmove` command

With `touchDragCommand: true`, dragging anywhere the pad isn't emits one
`touchmove:<dx>,<dy>` command **per frame** — a look stick, a camera pan, a swipe. Sixty
pointermove events between two frames still produce exactly one command, because
`VirtualGamepadMaster.setVectorCommand()` sums them and drains once per flush (carrying a
sub-pixel remainder forward rather than dropping it).

It is refused while any visible wheel is `floating`, since that wheel wants the same blank
space — the pad enforces this itself, not just the demo's toggle.

## API

```ts
pad.setLayout(layout);        // replace wholesale (releases any held input first)
pad.getLayout();              // the live object — mutate it, then:
pad.refresh();                // redraw after in-place edits
pad.getWidget(id);
pad.isHeld(id);               // is a finger on it right now
pad.stickDragging;            // wheel in use
pad.show() / pad.hide();      // hide() also releases everything, so no keys stick
pad.onEvent = (e) => {};      // press / double / stick events, incl. whether a press was a move-in
pad.releaseAll();
pad.partnersOf(id) / pad.arePartners(a, b);   // combo membership
```

Geometry helpers (`buildHull`, `hullContains`, `resolveStick`, `snapAngle`, `tickAngles`,
`anchorPoint`) are exported too.

## Notes

- The pad sets `VirtualGamepadMaster.analogThreshold = 0`, because it applies its own dead zone
  and a second threshold would eat the low end of the range.
- `Input.command` is only ever set by the virtual pad. Keyboard and gamepad masters leave it
  undefined, so a game can treat its presence as "this came from touch".
- It extends `DguElement` from domgameui but is **not** a `DguControl` — it lives outside the
  cursor/focus system, being pure touch input.

MIT © hocti
