"""Cuts the views of the applications (screenshots) into assets/apps/atlas.webp.

    python3 tools/build_apps_atlas.py CARPETA_DE_CAPTURAS

Expects 900 x 700 screenshots named <app>_<n>.png. An application without
public screenshots gets a card with only its name. Prints the cells of each
application, to copy into scripts/apps.js.
"""
import glob
import os
import sys

from PIL import Image, ImageDraw, ImageFont

COLUMNS, ROWS, W, H = 8, 8, 128, 160
# Parts of the window worth showing, as (left, top, width); 4:5 upright.
VIEWS = {
    "plantimania": [(250, 170, 300), (80, 30, 520), (330, 200, 200)],
    "simply": [(170, 100, 230), (20, 0, 520), (225, 110, 120)],
    "biblioteca": [(20, 190, 190), (440, 190, 190), (180, 60, 460), (640, 330, 200)],
}
# Personal data on the screenshots, wiped before cutting: (top, bottom) of the
# strip in the first one and in the others.
WIPE = {"plantimania": ((308, 342), (43, 67))}
NAMES = {"serdel": ["PORTAL", "DE SERDEL"]}


def font(size):
    for path in glob.glob("/usr/share/fonts/**/*.ttf", recursive=True):
        if os.path.basename(path) in ("DejaVuSans.ttf", "LiberationSans-Regular.ttf"):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default(size)


def main(folder):
    atlas = Image.new("RGB", (COLUMNS * W, ROWS * H), "#808488")
    cells, k = {}, 0

    def put(app, card):
        nonlocal k
        atlas.paste(card, (k % COLUMNS * W, k // COLUMNS * H))
        cells.setdefault(app, []).append(k)
        k += 1

    for app, views in VIEWS.items():
        shots = [Image.open(f).convert("RGB") for f in sorted(glob.glob(f"{folder}/{app}_*.png"))]
        if app in WIPE:
            for n, shot in enumerate(shots):
                top, bottom = WIPE[app][min(n, 1)]
                shot.paste(shot.crop((0, bottom, shot.width, bottom + 1)).resize((shot.width, bottom - top)), (0, top))
        for i in range(20):
            shot = shots[i % len(shots)]
            x, y, w = views[(i // len(shots) + i) % len(views)]
            h = min(int(w * H / W), 700 - y)
            put(app, shot.crop((x, y, x + int(h * W / H), y + h)).resize((W, H), Image.LANCZOS))
    for app, lines in NAMES.items():
        for paper, ink in (("#f1efe9", "#16181a"), ("#16181a", "#f1efe9"), ("#c9ccc6", "#16181a"), ("#2f3a34", "#f1efe9")):
            card = Image.new("RGB", (W, H), paper)
            d = ImageDraw.Draw(card)
            for n, text in enumerate(lines):
                d.text((11, 112 + n * 17), text, fill=ink, font=font(14))
            d.line((11, 102, 40, 102), fill=ink, width=2)
            put(app, card)
    atlas.save("assets/apps/atlas.webp", quality=76, method=6)
    print(cells, os.path.getsize("assets/apps/atlas.webp") // 1024, "KB")


main(sys.argv[1])
