"""Assemble both closed beta archives from the exported game and compiled server."""
import subprocess
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

from beta_files import image_files

root = Path(__file__).resolve().parents[2]
exports = root / "apps/godot/exports"
windows = exports / "windows"
# Use the same API as the desktop and browser clients. Never package the
# developer's node_modules, environment, service data or signing files.
pnpm = "pnpm.cmd" if sys.platform == "win32" else "pnpm"
for command in (["exec", "prisma", "generate"], ["build"]):
    subprocess.run([pnpm, "--filter", "@warewolf-party/api", *command], cwd=root, check=True)

beta = root / "apps/village/beta"
deployment = (beta / "Deploy.md").read_text(encoding="utf-8")
(exports / "Deploy.md").write_text(deployment, encoding="utf-8")
release = ["compose.yaml", "compose.network.yaml", "init.cjs", ".env.example", "Deploy.md"]
server = [(beta / name, name) for name in release]
server.extend(image_files(root))
guide = (root / "docs/GODOT_GAME.md").read_text(encoding="utf-8").split("## Run from source")[0]
guide = guide.replace("the server deployment guide](../apps/village/beta/Deploy.md)", "the server deployment guide](Deploy.md)")
guide = guide.replace("../apps/godot/exports/windows/", "windows/").replace(
    "[Android debug APK](../apps/godot/exports/android/WerewolfLiesByFirelight-debug.apk)",
    "separate Android debug APK",
).replace("from the built workspace", "after extracting the archive")
(exports / "Guide.md").write_text(guide, encoding="utf-8")

def bundle(name, files, notes):
    dest = exports / name
    with ZipFile(dest, "w", compression=ZIP_DEFLATED, compresslevel=1) as archive:
        for path, entry in server + files:
            archive.write(path, entry)
        archive.writestr("Guide.md", notes)
    with ZipFile(dest) as archive:
        for _, entry in server + files:
            archive.getinfo(entry)
        invalid = archive.testzip()
        if invalid:
            raise ValueError(f"Failed archive check for {invalid}")
    print(f"Verified {dest.name} ({dest.stat().st_size:,} bytes)")

notices = ["Godot-notices.txt", "ws-LICENSE.txt", "zod-LICENSE.txt"]
portable = notices + ["Werewolf - Lies by Firelight.exe", "node.exe", "host.cjs", "Local Server.cmd", "Host Party.cmd", "Play.txt", "Node-LICENSE.txt"]
bundle("Werewolf-Lies-by-Firelight.zip", [(windows / file, "windows/" + file) for file in portable], guide)
host = [(root / "apps/village/provision-admin.cjs", "provision-admin.cjs")]
host.extend((windows / file, file) for file in notices)
notes = (root / "docs/GODOT_GAME.md").read_text(encoding="utf-8")
operator = notes.split("### Operating a shared host")[1].split("On a Mac with Xcode")[0]
bundle("Werewolf-Lies-by-Firelight-Host.zip", host, deployment + "\n\n## Standalone Node server\n" + operator)

if sys.platform == "win32":
    subprocess.run(["node", str(Path(__file__).with_name("publish.mjs")), "Archives"], check=True)

