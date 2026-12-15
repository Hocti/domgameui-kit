# domgameui-kit — agent guide

One git repository, several npm packages. Read the package's own `AGENTS.md` / README for its
rules; this file only holds what is true for all of them.

1. **A kit package is a finished piece of UI on domgameui.** It may depend on `domgameui`,
   `controlwrap`, `gamepad_fonts`, `lit-html`. Never on a game, a shell, Electron, Steam, a
   netcode package, or any workspace-only `packages/*` (`@mono/configs` as a dev dependency only).
   A game reaches it through ports the package declares, never the other way round.
2. **A package depends on a sibling only through its npm name**, never by a relative path across
   package folders. Each must still build and publish alone.
3. **Everything selectable is reachable with a gamepad alone**, and right-click is cancel — the
   same rules as every domgameui screen (domgame AGENTS.md rules 13–15).
4. **Public `.d.ts` signatures use `number`**, never the ambient `int`/`uint`.
5. **Never commit `dist/`.**
