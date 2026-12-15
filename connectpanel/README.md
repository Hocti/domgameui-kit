# connectpanel

The connection panels an online game needs around its room list, for
[domgameui](https://github.com/Hocti/domgameui):

| Panel                             | What the player does there                                                                        |
| --------------------------------- | ------------------------------------------------------------------------------------------------- |
| `openDetails(port, t, onSaved?)`  | Chooses the room list server and a TURN server of their own, and tests it                         |
| `openManual(port, t)`             | Picks a side: open a room and invite a friend, or answer an invite                                |
| `openHostInvite(port, t)`         | Sends one friend an invite as a link, a QR code or text, and pastes the reply code they send back |
| `openJoinCode(port, t)`           | Pastes a room's code, or the link that carries it, and goes in                                    |
| `openGuestInvite(port, t, code?)` | Pastes an invite (or arrives with one from a link), and sends the reply code back                 |

**Invites by hand are for rooms no server lists.** A room on a list needs no reply: share its link or
code with any number of friends (`copyText`), and let them in by the link or `openJoinCode`.

A text copied elsewhere is never typed, so there is no input for it: a Paste button, Ctrl+V, and a box
showing what was pasted. Text that `port.fits` refuses is not shown, only reported.

No netcode in it: you implement the ports in [`src/types.ts`](src/types.ts) over whatever makes
your connections. Every control is reachable with a gamepad alone.

```bash
pnpm add connectpanel
```

```ts
import { openHostInvite } from 'connectpanel';
import { inviteLink } from '@domgame-netkit/netlobby';

openHostInvite(
	{
		createInvite: async () => {
			const { code } = await lobby.createInvite();
			return { code, link: inviteLink(location.href, code) }; // link: null where there is no web page to open
		},
		fits: (text) => isReply(text), // your check: try decodeInvite(text), and look at its kind
		acceptReply: (text) => lobby.acceptReply(text),
		failed: (err) => showError(err),
	},
	(key, vars) => translate(key, vars)
);
```

**Open a panel from a screen's `enterAni`, after `super.enterAni()`, never from its
`connectedCallback`.** A screen becomes the active one after it is connected, and would take the
controls back from a panel opened before that.

Colours are `--cp-*` custom properties; set them on `:root`. One dependency of its own:
[`uqr`](https://github.com/unjs/uqr), which draws the QR code.

MIT © hocti
