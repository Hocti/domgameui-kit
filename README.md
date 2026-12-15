# domgameui-kit

Ready-made UI pieces built on [domgameui](https://github.com/Hocti/domgameui): whole panels and
controls a game mounts as they are, instead of building them again from domgameui's abstract
elements. Separate npm packages in one repository.

| Package                          | What it does                                                                               |
| -------------------------------- | ------------------------------------------------------------------------------------------ |
| [`roompanel`](roompanel)         | In-game room panel: roster, ping and route, host controls, rollback tuning, P2P voice chat |
| [`connectpanel`](connectpanel)   | Connection panels: TURN and server settings, invites by link, QR code or text              |
| [`domvirtualpad`](domvirtualpad) | Configurable on-screen touch gamepad (SVG) that feeds controlwrap's virtual gamepads       |

They depend on `domgameui`, `controlwrap` and `lit-html`, and on nothing else of the workspace.

Part of the **domgame** family: [domgame](https://github.com/Hocti/domgame) (the workspace and
template games), the domgameui libraries, and
[domgame-netkit](https://github.com/Hocti/domgame-netkit) (netcode).

## Layout

The folder has no `package.json` of its own. It is developed inside the
[domgame](https://github.com/Hocti/domgame) pnpm workspace, whose glob `libs/*/*` picks up each
package here. Each package keeps its own README, tests and, where it has one, AGENTS.md.

## License

MIT
