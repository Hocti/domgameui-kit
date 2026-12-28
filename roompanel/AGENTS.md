# `roompanel`

The in-game room panel — roster, ping, TURN mark, host controls, rollback tuning, voice chat — as one
`DguPanel` any game on `domgameui` can mount.

## Boundary

- Depends only on `domgameui`, `controlwrap` and `lit-html`. Never a game, never `packages/`,
  never a shell, Electron or Steam.
- **The game is reached only through `RoomPort` and `VoiceTransport`** (`src/types.ts`). Nothing
  in here may learn what a lobby, a session or a transport is. Adding a method to a port is a
  design decision; importing something concrete is a bug.
- Public signatures use `number`, never the ambient `int`/`uint`.
- Ships no assets and no CSS file. One injected stylesheet, themed by `--rp-*` properties.

## The parts

| File | Owns |
| --- | --- |
| `src/types.ts` | The two ports. Read this first — everything else is written against it. |
| `src/controller.ts` | The `info` tap/hold gesture and Tab, the panels' lifetime, the input mode while one is open, the badge, and the join/leave/new-host notices. |
| `src/RoomPanel.ts` | The modal itself. Capability first, then role, then draw. |
| `src/LeavePanel.ts` | Leaving: a question for a guest, a choice of successor for a host. |
| `src/Toasts.ts` | The notices themselves. |
| `src/VoiceMeter.ts` | The ring beside each voice button that thickens with that player's voice. Driven by `controller.frame`, never by a render. |
| `src/controls.ts` | Concrete `rp-*` widgets, because domgameui's are all abstract. |
| `src/voice/backend.ts` | The audio seam. A Steam-native voice API goes here, not in `VoiceChat`. |
| `src/voice/*` | Capture → Opus → datagram → per-peer decode → scheduled playback. |

## Rules that are easy to break

1. **`info` is read from the raw system channel, not from `captureInput`.** A UI tap is raised on
   the frame the key goes *down*, so a tap-driven implementation flashes the panel open at the
   start of every hold. Count `ui_pressing`, decide on release. Pinned by `test/controller.test.ts`.
   Tab toggles on a short press and opens a temporary panel after 250 ms. Keyup and blur close
   the temporary panel.
2. **A hold must work without a lock key.** CapsLock cannot be held on macOS; controlwrap's
   `KEYBOARD_HARDCODE_UI_ALIAS` is why `` ` `` exists. Never build a gesture on a *held* primary.
3. **Hide what cannot work; lock what could.** `RoomPowers` false → the control is not drawn.
   Not host → not drawn. Locked is for a control that would work under other circumstances.
4. **Nothing catches up.** A voice stream that falls behind is reset, not replayed. See the header
   of `src/voice/playback.ts`.
5. **The microphone never outlives the room.** `controller.frame` closes it the moment
   `RoomPort.inRoom()` goes false, whatever else did or did not happen.
6. **The mic starts off unless explicitly enabled in the game profile.** Never persist a live mic toggle.
7. **A panel of this library never stops the match behind it** (`static overGame = true`): one
   machine that stops simulating stalls every other. A new panel here needs the flag too.

8. **Room sounds follow membership events.** Unlock their independent audio context on browser
   interaction. Foreground and background tabs use the same callback path. An attention packet
   targets one present peer and uses reliable delivery.
9. **A push-to-talk hold owns the outgoing voice route.** Drop queued capture at route changes,
   close temporary capture on release, and use addresses scoped to the recipient or team. Team
   assignments come from active human match seats. A shared machine with opposing seats cannot
   receive team traffic.

Run `pnpm test`, `pnpm typecheck` and `pnpm build` inside this directory before publishing.
