#!/usr/bin/env python3
"""Render demo.mp4 from the real terminal output of the live demo.

Reads demo/transcript.txt (produced by demo/demo.sh from an actual run of
`node src/cli.ts demo`) and renders it as a terminal-style video: dark
background, monospace font, typewriter reveal with scrolling. No footage is
faked — every character on screen comes from the real transcript.

Requirements: Pillow (pip install pillow) and ffmpeg on PATH.
Usage: python3 demo/render-video.py [--in demo/transcript.txt] [--out demo/demo.mp4]
Output: 1280x720, 30 fps, H.264, well under the 3-minute demo cap.
"""
import argparse
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont

WIDTH, HEIGHT = 1280, 720
FPS = 30
BG = (13, 17, 23)          # GitHub-dark background
FG = (230, 237, 243)       # near-white text
ACCENT = (63, 185, 80)     # green for the prompt line
DIM = (139, 148, 158)      # grey for the footer
FONT_PATH = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"
FONT_SIZE = 20
LINE_HEIGHT = 28
MARGIN_X, MARGIN_Y = 36, 30
MAX_LINES = (HEIGHT - 2 * MARGIN_Y) // LINE_HEIGHT  # 23 lines visible


def load_font(size: int) -> ImageFont.FreeTypeFont:
    try:
        return ImageFont.truetype(FONT_PATH, size)
    except OSError:
        return ImageFont.load_default()


def wrap_lines(text: str, font: ImageFont.FreeTypeFont, max_width: int) -> list[str]:
    """Wrap long lines to the terminal width, breaking at spaces when possible
    (falls back to a hard cut for unbreakable strings like long URLs)."""
    out: list[str] = []
    for raw in text.split("\n"):
        line = raw.rstrip("\n")
        while font.getlength(line) > max_width:
            # largest prefix that fits
            lo, hi = 0, len(line)
            while lo < hi:
                mid = (lo + hi + 1) // 2
                if font.getlength(line[:mid]) <= max_width:
                    lo = mid
                else:
                    hi = mid - 1
            cut = lo
            space = line.rfind(" ", 0, lo)
            if space > lo * 0.5:  # break at a word boundary when sensible
                cut = space
            out.append(line[:cut])
            line = line[cut:].lstrip()
        out.append(line)
    return out


def render_frame(lines: list[str], font: ImageFont.FreeTypeFont) -> Image.Image:
    img = Image.new("RGB", (WIDTH, HEIGHT), BG)
    draw = ImageDraw.Draw(img)
    visible = lines[-MAX_LINES:]
    for i, line in enumerate(visible):
        color = ACCENT if line.startswith("$ ") else FG
        draw.text((MARGIN_X, MARGIN_Y + i * LINE_HEIGHT), line, font=font, fill=color)
    draw.text(
        (MARGIN_X, HEIGHT - 24),
        "Long Tail Scout — every number from the live CoinGecko API",
        font=ImageFont.truetype(FONT_PATH, 14),
        fill=DIM,
    )
    return img


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--in", dest="inp", default="demo/transcript.txt")
    ap.add_argument("--out", dest="out", default="demo/demo.mp4")
    args = ap.parse_args()

    try:
        transcript = open(args.inp, encoding="utf-8").read()
    except OSError as e:
        print(f"cannot read {args.inp}: {e} — run ./demo/demo.sh first", file=sys.stderr)
        return 1

    font = load_font(FONT_SIZE)
    max_width = WIDTH - 2 * MARGIN_X
    lines = wrap_lines("$ node src/cli.ts demo\n" + transcript, font, max_width)

    ffmpeg = subprocess.Popen(
        [
            "ffmpeg", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24",
            "-s", f"{WIDTH}x{HEIGHT}", "-r", str(FPS), "-i", "-",
            "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p",
            "-crf", "20", "-preset", "medium", "-movflags", "+faststart",
            args.out,
        ],
        stdin=subprocess.PIPE,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    assert ffmpeg.stdin is not None

    def push(img: Image.Image, times: int = 1) -> None:
        data = img.tobytes()
        for _ in range(times):
            ffmpeg.stdin.write(data)

    shown: list[str] = []
    current = ""
    hold = render_frame(["$ node src/cli.ts demo"], font)
    push(hold, FPS)  # 1s on the command line before typing starts

    for line in lines[1:]:
        # type the line character by character (2 chars per frame)
        for j in range(0, len(line) + 2, 2):
            current = line[:j]
            push(render_frame([*shown, current], font))
        shown.append(line)
        current = ""
        push(render_frame(shown, font), 6)  # brief pause at end of line

    push(render_frame(shown, font), 2 * FPS)  # 2s hold on the final screen
    ffmpeg.stdin.close()
    rc = ffmpeg.wait()
    if rc != 0:
        print("ffmpeg failed", file=sys.stderr)
        return 1
    print(f"wrote {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
