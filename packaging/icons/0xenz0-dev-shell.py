#!/usr/bin/env python3
"""Provisional 0xenz0-dev Shell icon: a pixel "0x" in Cyber Nexus Dark colors.

Writes 0xenz0-dev-shell-<side>.png (16, 32, 48, 64, 128, 256) next to this
file, scaled from one 16x16 grid without smoothing, then packs them with
ico.py into 0xenz0-dev-shell.ico (what crates/app/build.rs embeds).
Standard library only. Usage: python3 0xenz0-dev-shell.py
"""

import struct
import subprocess
import sys
import zlib
from pathlib import Path

# 16x16: '.' clear, 'b' background, 'r' border, 'c' cyan "0", 'm' magenta "x".
GRID = [
    "..rrrrrrrrrrrr..",
    ".rbbbbbbbbbbbbr.",
    "rbbbbbbbbbbbbbbr",
    "rbbbbbbbbbbbbbbr",
    "rbbcccbbbbbbbbbr",
    "rbcbbbcbbbbbbbbr",
    "rbcbbccbbbbbbbbr",
    "rbcbcbcbmbbbmbbr",
    "rbccbbcbbmbmbbbr",
    "rbcbbbcbbbmbbbbr",
    "rbbcccbbbmbmbbbr",
    "rbbbbbbbmbbbmbbr",
    "rbbbbbbbbbbbbbbr",
    "rbbbbbbbbbbbbbbr",
    ".rbbbbbbbbbbbbr.",
    "..rrrrrrrrrrrr..",
]
COLORS = {
    ".": (0, 0, 0, 0),
    "b": (0x08, 0x08, 0x08, 255),
    "r": (0x2B, 0x2B, 0x30, 255),
    "c": (0x00, 0xE5, 0xFF, 255),
    "m": (0xFF, 0x2D, 0xB2, 255),
}
SIDES = (16, 32, 48, 64, 128, 256)


def png(side):
    scale = side // len(GRID)
    rows = b""
    for y in range(side):
        line = GRID[y // scale]
        rows += b"\x00" + b"".join(bytes(COLORS[line[x // scale]]) for x in range(side))

    def chunk(kind, data):
        body = kind + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body))

    header = struct.pack(">IIBBBBB", side, side, 8, 6, 0, 0, 0)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header)
            + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b""))


def main():
    here = Path(__file__).resolve().parent
    assert all(len(row) == len(GRID) for row in GRID), "the grid must be square"
    paths = []
    for side in SIDES:
        path = here / f"0xenz0-dev-shell-{side}.png"
        path.write_bytes(png(side))
        paths.append(str(path))
    subprocess.run([sys.executable, str(here / "ico.py"), str(here / "0xenz0-dev-shell.ico"), *paths], check=True)
    # Only the .ico is embedded; the 256 px PNG stays as the preview.
    for path in paths[:-1]:
        Path(path).unlink()


if __name__ == "__main__":
    main()
