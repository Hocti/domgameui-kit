# roompanel

An in-game room panel for [domgameui](https://github.com/Hocti/domgameui): who is in the room,
how well each of them is connected, what the host can do about it, and peer-to-peer voice chat.

Transport-agnostic. You implement one interface over whatever you already have — Steam lobbies, a
WebSocket relay, a WebRTC mesh, a fixture — and get the whole panel for it. Every control is
reachable with a gamepad alone.

```bash
pnpm add roompanel
```

## Use

```ts
import { initRoomPanel } from 'roompanel';

const panel = initRoomPanel({
	room: myRoomPort,       // see below
	voice: myVoiceTransport, // omit for a panel with no voice chat
	t: (key, vars) => translate(key, vars),
});

// once per rendered frame, with controlwrap's system channel
panel.frame(inputs.system);
```

`info` **tapped** opens and closes the panel. `info` **held** turns your microphone on and off
without opening anything — the moment you want that is usually mid-match. On a gamepad `info` is
Back; on a keyboard it is CapsLock, or `` ` `` where a hold is needed (a lock key cannot be held
on macOS).

## The two interfaces

`RoomPort` is the room: `members()`, `isHost()`, `powers()`, `kick()`, `transferHost()`,
`tuning()`, the host's global voice switch, and an `onChange` for when any of that moves. Nothing
throws and nothing is awaited — a button asks, the room answers by changing.

`VoiceTransport` is one unreliable datagram lane: `send(to, bytes)` and `onPacket(cb)`. There is
no reliable option, because a late voice packet is worth nothing.

Both are documented in full in [`src/types.ts`](src/types.ts).

## Voice

Opus at 24 kbit/s through WebCodecs, 20 ms frames, two frames per datagram. Each peer gets its own
decoder and its own gain node, so "mute that one person" costs nothing and affects nobody else.
Loss is not concealed and not retransmitted: what arrives is played, what does not is gone.

Three independent switches decide whether a sound is made — the host's room-wide switch, your own
microphone (off at the start of every session), and your per-peer mutes. The microphone is opened
the first time you ask for it and never before, so the browser's permission prompt appears next to
the button that explains it.

Where WebCodecs or a microphone is missing, the controls lock and the panel says which of the
several possible reasons it was.

## Styling

No CSS framework and no stylesheet to import. The panel injects one sheet whose every colour is a
`--rp-*` custom property; set them on `:root` to make it match your game.

MIT © hocti
