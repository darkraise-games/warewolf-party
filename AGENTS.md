# Game exports

- Deliver every Windows-built game export to `D:\Games Test`. Keep the playable files under `D:\Games Test\Werewolf-Party\` in the matching `windows`, `web`, `android`, or menu review folder. Put the game and host ZIPs directly in `D:\Games Test`.
- Use `pnpm.cmd game:export` with the requested targets. Run `python apps/village/archive.py` when packaging Windows and Web. These commands publish automatically. After a direct Godot export, publish the completed targets with `node apps/village/publish.mjs Windows Web Android`, listing only the targets built.
- Treat `apps/godot/exports` as staging. Verify the delivered files and link to the copies in `D:\Games Test`. Report any delivery failure. Preserve unrelated files and player data.
