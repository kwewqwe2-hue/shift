"""Export a runnable Windows build and its portable ZIP with the matching Godot templates."""
import argparse
import os
import subprocess
import tempfile
import zipfile
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[1]
TITLE = "100 Percent Chance of Robbery"

def godot(executable, *args):
    result = subprocess.run([executable, "--headless", "--path", str(PROJECT), *map(str, args)],
                            capture_output=True, cwd=PROJECT)
    log = (result.stdout + result.stderr).decode("utf-8", errors="replace")
    problems = [line for line in log.splitlines() if "ERROR:" in line]
    if result.returncode or problems:
        raise SystemExit(log[-5000:])
    return log

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--godot", default=os.environ.get("GODOT_BIN", "godot"))
    parser.add_argument("--out", type=Path, default=PROJECT.parent / "builds")
    args = parser.parse_args()
    out = args.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    godot(args.godot, "--editor", "--import")
    with tempfile.TemporaryDirectory(prefix="robbery-export-", dir=out) as scratch:
        stage = Path(scratch)
        game = stage / (TITLE + ".exe")
        godot(args.godot, "--export-release", "Windows Desktop", game)
        godot(args.godot, "--script", "res://tools/export_notices.gd", "--", stage / "THIRD_PARTY_NOTICES.txt")
        expected = [game, stage / "match_rules.windows.x86_64.dll", stage / "THIRD_PARTY_NOTICES.txt"]
        if not all(item.is_file() and item.stat().st_size > 0 for item in expected):
            raise SystemExit("The executable, rules library or notices were not generated")
        archive = stage / "100-Percent-Chance-of-Robbery-Windows-x64.zip"
        with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as package:
            for item in expected:
                package.write(item, arcname=item.name)
        target = out / "windows"
        target.mkdir(exist_ok=True)
        for item in expected:
            os.replace(item, target / item.name)
        os.replace(archive, out / archive.name)
        print(target / game.name)
        print(out / archive.name)

if __name__ == "__main__":
    main()

