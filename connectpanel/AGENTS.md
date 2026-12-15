# `connectpanel`

Connection details, manual connection, and the two sides of an invite, as `DguPanel`s.

- Depends on `domgameui`, `lit-html` and `uqr`. The game is reached only through the ports in
  `src/types.ts`; what a lobby, an ICE server or an SDP is stays outside.
- **The port words every failure** (`failed(err)`), the panel never does: the same error means
  different advice in different games.
- **A QR code holds the link and nothing else**, so a phone's camera opens the game by itself. It is
  drawn black on white with its quiet zone, whatever the theme.
- **Reading the clipboard can be refused.** The field is always there to paste into; the button is
  the shortcut.
- One injected stylesheet (`src/style.ts`), themed by `--cp-*`.

| File                                                | Owns                                  |
| --------------------------------------------------- | ------------------------------------- |
| `src/open.ts`                                       | The four ways in                      |
| `src/DetailsPanel.ts`                               | Server and TURN fields, the TURN test |
| `src/HostInvitePanel.ts`, `src/GuestInvitePanel.ts` | One invite, from each side            |
| `src/send.ts`                                       | Copy and share                        |

`pnpm test`, `pnpm typecheck`, `pnpm build`.
