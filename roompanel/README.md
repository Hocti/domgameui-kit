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
	room: myRoomPort, // see below
	voice: myVoiceTransport, // omit for a panel with no voice chat
	t: (key, vars) => translate(key, vars),
});

// once per rendered frame, with what controlwrap read
panel.frame(inputs);

// wherever the game's own "leave the room" is
panel.leave();
```

`info` **tapped** opens and closes the panel. `info` **held** turns your microphone on and off
without opening anything — the moment you want that is usually mid-match. On a gamepad `info` is
Back; on a keyboard it is CapsLock, or `` ` `` where a hold is needed (a lock key cannot be held
on macOS), and Tab wherever `tabKey` answers true.

**Tab belongs to the panel wherever `tabKey` is used**: keep it from players' own key mappings
(controlwrap's `reservedKeys: ['Tab']`), or one press does two jobs.

With voice chat, a ring beside each voice button thickens with that player's voice.

The panel may be opened over a running match: the match goes on (`DguPanel.overGame`), with nobody
at that machine's controls until it closes.

`leave()` asks first. A guest answers yes or no; a host with company chooses who takes the room
over, or closes it for everyone. While the room cannot change hands (a running match, usually),
`powers().transferHostNote` tells them why.

When somebody joins, leaves or becomes the host, everyone else in the room gets a short notice. `say(text)` adds one of the game's own.

## The two interfaces

`RoomPort` is the room: `members()` (with who plays at each machine, who is on a TURN server, who is being waited for), `departure()` (why somebody went), `isHost()`, `powers()`,
`kick()`, `transferHost()`, `leave()`, `tuning()`, the host's voice switch and per-person mutes, and
an `onChange` for when any of that moves. Nothing throws, and only `transferHost()` is awaited — a
button asks, the room answers by changing.

`VoiceTransport` is one unreliable datagram lane: `send(to, bytes)` and `onPacket(cb)`. There is
no reliable option, because a late voice packet is worth nothing.

Both are documented in full in [`src/types.ts`](src/types.ts).

## Voice

Opus at 24 kbit/s through WebCodecs, 20 ms frames, two frames per datagram. Each peer gets its own
decoder and its own gain node, so "mute that one person" costs nothing and affects nobody else.
Loss is not concealed and not retransmitted: what arrives is played, what does not is gone.

Four independent switches decide whether a sound is made — the host's room-wide switch, the host's
mute of one person, your own microphone (off at the start of every session), and your per-peer
mutes, which nobody else is told about. The microphone is opened
the first time you ask for it and never before, so the browser's permission prompt appears next to
the button that explains it.

Where WebCodecs or a microphone is missing, the controls lock and the panel says which of the
several possible reasons it was.

## Styling

No CSS framework and no stylesheet to import. The panel injects one sheet whose every colour is a
`--rp-*` custom property; set them on `:root` to make it match your game.

MIT © hocti
