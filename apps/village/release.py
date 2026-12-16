"""Stage Docker builds or assemble the small, pull-only Compose release."""
import argparse
import json
import shutil
import subprocess
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

from beta_files import image_files

root = Path(__file__).resolve().parents[2]
beta = root / "apps/village/beta"


def stage(directory):
    directory.mkdir(parents=True)
    for source, name in image_files(root):
        target = directory / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, target)


def bundle(destination, village, accounts):
    # Resolve the override in CI. Keep all host-specific settings and paths relative.
    images = {"village": village, "accounts": accounts}
    override = "services:\n" + "".join(
        f"  {service}:\n    build: !reset null\n    image: {json.dumps(image)}\n"
        for service, image in images.items()
    )
    compose = subprocess.check_output(
        ["docker", "compose", "-f", "compose.yaml", "-f", "-", "config",
         "--no-interpolate", "--no-normalize", "--no-path-resolution"],
        input=override.encode(), cwd=beta,
    )
    with ZipFile(destination, "w", compression=ZIP_DEFLATED) as archive:
        archive.writestr("compose.yaml", compose)
        for name in ("compose.network.yaml", ".env.example", "init.cjs", "Deploy.md"):
            archive.write(beta / name, name)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("stage").add_argument("directory", type=Path)
    release = commands.add_parser("bundle")
    release.add_argument("destination", type=Path)
    release.add_argument("village")
    release.add_argument("accounts")
    args = parser.parse_args()
    if args.command == "stage":
        stage(args.directory)
    else:
        bundle(args.destination, args.village, args.accounts)
