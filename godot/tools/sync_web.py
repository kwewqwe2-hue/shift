"""Synchronize match rules, rendering, atlases and the sound library from the web game."""
import argparse
import shutil
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[1]
MODEL = ("course", "oldtown", "field", "port", "orchard", "chase", "chase-camera",
         "weather-course", "opening", "art-frame")

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--web", type=Path, default=PROJECT.parent)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    web = args.web.resolve()
    files = [(web / (name + ".js"), PROJECT / "shared" / (name + ".js")) for name in MODEL]
    art_dir = web / "art"
    if not (art_dir / "atlas.js").is_file():
        raise SystemExit("Missing art/atlas.js in " + str(web))
    files.extend((item, PROJECT / "art" / item.name) for item in art_dir.iterdir()
                 if item.name == "atlas.js" or item.suffix == ".png")
    audio_dir = web / "audio"
    files.extend((audio_dir / name, PROJECT / "audio" / name) for name in ("bank.js", "CREDITS.txt"))
    files.extend((item, PROJECT / "audio" / item.name) for item in sorted(audio_dir.glob("*.ogg")))
    mismatches = []
    for source, dest in files:
        if dest.is_file() and source.read_bytes() == dest.read_bytes():
            continue
        mismatches.append(dest.relative_to(PROJECT).as_posix())
        if not args.check:
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, dest)
    if args.check and mismatches:
        raise SystemExit("Out of sync: " + ", ".join(mismatches))
    print(f"{len(files)} shared runtime files verified, {len(mismatches)} updated.")

if __name__ == "__main__":
    main()

