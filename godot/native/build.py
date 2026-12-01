"""Build the embedded QuickJS library for Godot on Windows x86_64."""
import argparse
import concurrent.futures
import os
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PIN = "6a9fe9af5ca0bf7c49ae697edef44864272317d1"
TAG = "v0.11.0"
SOURCES = ["cutils", "dtoa", "libregexp", "libunicode", "quickjs"]

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--godot", default=os.environ.get("GODOT_BIN", "godot"))
    parser.add_argument("--cc", default=os.environ.get("CC", "gcc"))
    parser.add_argument("--quickjs", type=Path, help="Existing checkout of the pinned release")
    args = parser.parse_args()
    build = ROOT / ".build"
    build.mkdir(exist_ok=True)
    qjs = args.quickjs.resolve() if args.quickjs else build / "quickjs"
    if not qjs.exists():
        subprocess.run(["git", "clone", "--branch", TAG, "--depth", "1",
                        "https://github.com/quickjs-ng/quickjs.git", str(qjs)], check=True)
    sha = subprocess.check_output(["git", "-C", str(qjs), "rev-parse", "HEAD"], text=True).strip()
    if sha != PIN:
        raise SystemExit("QuickJS checkout does not match the shipped version")
    subprocess.run([args.godot, "--headless", "--dump-gdextension-interface"], cwd=build, check=True)
    options = [args.cc, "-O2", "-std=gnu11", "-fno-asynchronous-unwind-tables", "-fno-unwind-tables",
               "-D_GNU_SOURCE", "-DWIN32_LEAN_AND_MEAN", "-D_WIN32_WINNT=0x0601",
               "-I" + str(build), "-I" + str(qjs)]
    sources = [qjs / (s + ".c") for s in SOURCES] + [ROOT / "bridge.c"]
    def compile_one(source):
        obj = build / (source.stem + ".o")
        subprocess.run(options + ["-c", str(source), "-o", str(obj)], check=True)
        return str(obj)
    with concurrent.futures.ThreadPoolExecutor(max_workers=min(6, os.cpu_count() or 1)) as executor:
        objects = list(executor.map(compile_one, sources))
    addon = ROOT.parent / "addons" / "match_rules"
    dest = addon / "bin" / "match_rules.windows.x86_64.dll"
    dest.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run([args.cc, "-shared", "-static", "-static-libgcc", "-s", "-o", str(dest),
                    *objects, "-lwinpthread", "-lm"], check=True)
    shutil.copy2(qjs / "LICENSE", addon / "LICENSE-QuickJS.txt")
    print(dest)

if __name__ == "__main__":
    main()

