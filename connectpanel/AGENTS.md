# `connectpanel`

Connection details, manual connection, and the two sides of an invite, as `DguPanel`s.

- Depends on `domgameui`, `lit-html` and `uqr`. The game is reached only through the ports in
  `src/types.ts`; what a lobby, an ICE server or an SDP is stays outside.
- **The port words every failure** (`failed(err)`), the panel never does: the same error means
  different advice in different games.
- **A QR code holds the link and nothing else**, so a phone's camera opens the game by itself. It is
  drawn black on white with its quiet zone, whatever the theme.
- **Pasted text goes through `PastePanelBase`, never into an input.** Reading the clipboard can be
  refused, so Ctrl+V works as well, for the panel in front only.
- One injected stylesheet (`src/style.ts`), themed by `--cp-*`.

| File                                                | Owns                                  |
| --------------------------------------------------- | ------------------------------------- |
| `src/open.ts`                                       | The five ways in                      |
| `src/DetailsPanel.ts`                               | Server and TURN fields, the TURN test |
| `src/HostInvitePanel.ts`, `src/GuestInvitePanel.ts` | One invite, from each side            |
| `src/PastePanelBase.ts`                             | The box and button for pasted text    |
| `src/JoinCodePanel.ts`                              | A room's code or link, pasted         |
| `src/send.ts`                                       | Copy and share                        |

`pnpm test`, `pnpm typecheck`, `pnpm build`.
