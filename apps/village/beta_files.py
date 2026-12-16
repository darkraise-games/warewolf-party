"""Shared allowlist for the beta ZIPs and the two release image contexts."""
from pathlib import Path


def image_files(root: Path):
    beta = root / "apps/village/beta"
    for name in (".dockerignore", "Dockerfile", "accounts/.dockerignore",
                 "accounts/Dockerfile", "accounts/start.cjs"):
        yield beta / name, name
    yield root / "apps/village/dist/host.cjs", "host.cjs"
    yield from account_files(root)
    web = root / "apps/godot/exports/web"
    for name in ("index.html", "index.js", "index.pck", "index.wasm", "index.worker.js",
                 "index.voice.worklet.js", "index.webmanifest", "local.js"):
        if not (web / name).is_file():
            raise FileNotFoundError(f"Missing {name}. Run pnpm game:export Web first.")
    for path in sorted(web.iterdir()):
        if path.is_file() and (path.name.startswith("index.") or path.name == "local.js"):
            yield path, "web/" + path.name


def account_files(root: Path):
    for file in ("package.json", "pnpm-workspace.yaml", "pnpm-lock.yaml"):
        yield root / file, "accounts/" + file
    for folder in ("apps/api", "packages/shared"):
        base = root / folder
        entry = "main.js" if folder == "apps/api" else "index.js"
        if not (base / "dist" / entry).is_file():
            raise FileNotFoundError(f"Missing compiled {folder}. Build it before packaging.")
        yield base / "package.json", f"accounts/{folder}/package.json"
        for path in sorted((base / "dist").rglob("*.js")):
            yield path, "accounts/" + path.relative_to(root).as_posix()
    prisma = root / "apps/api/prisma"
    for file in ("schema.prisma", "migrations/migration_lock.toml"):
        yield prisma / file, "accounts/apps/api/prisma/" + file
    for path in sorted((prisma / "migrations").glob("*/migration.sql")):
        yield path, "accounts/" + path.relative_to(root).as_posix()
