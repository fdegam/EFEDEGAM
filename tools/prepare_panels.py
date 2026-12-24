"""Cuts the drawings out of a project's presentation panels (PDF) into light WebP images.

    python3 tools/prepare_panels.py parasitar CARPETA_CON_LOS_PDF

Needs Pillow and pdftoppm (poppler). Each drawing gets two files in
assets/projects/<project>/: the one on the page, drawn at half the detail so
that its hairlines keep their strength, and `-z`, to read it up close. Only
pixels are written: no title, author, program or date of the original file.
"""
from pathlib import Path
import subprocess
import sys
import tempfile

from PIL import Image, ImageChops, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
Image.MAX_IMAGE_PIXELS = None

# Drawing: panel, box and the captions left out of it (as text on the page),
# in units of a panel 900 high.
CUTS = {
    "parasitar": {
        "seccion": (5, (0, 484, 632, 864), [[(28, 470), (50, 470), (50, 490), (28, 490)]]),
        "axonometria": (5, (20, 56, 505, 314), [
            [(20, 185), (70, 185), (152, 213), (152, 275), (20, 275)],
            [(20, 298), (225, 298), (225, 320), (20, 320)],
        ]),
        "vista": (5, (214, 317, 632, 481), []),
        "detalle": (5, (18, 318, 206, 470), [[(139, 456), (150, 456), (150, 475), (139, 475)]]),
        "panorama": (4, (24, 726, 608, 876), []),
        "residencia": (4, (25, 117, 309, 387), []),
        "estufa-fria": (4, (328, 117, 610, 387), []),
        "centro-ocupacional": (4, (25, 417, 309, 688), []),
        "colegio": (4, (328, 417, 608, 688), []),
        "panel-4": (4, None, []),
        "panel-5": (5, None, []),
    }
}


def page(pdf, dpi, folder):
    out = Path(folder) / f"{pdf.stem}-{dpi}"
    subprocess.run(["pdftoppm", "-r", str(dpi), "-thinlinemode", "solid", "-singlefile", "-png", str(pdf), str(out)], check=True)
    return Image.open(f"{out}.png").convert("RGB")


def cut(sheet, box, blanks):
    k = sheet.height / 900
    if box is None:
        return sheet
    sheet = sheet.copy()
    draw = ImageDraw.Draw(sheet)
    for shape in blanks:
        draw.polygon([(x * k, y * k) for x, y in shape], fill="white")
    image = sheet.crop([round(v * k) for v in box])
    ink = ImageChops.difference(image, Image.new("RGB", image.size, "white")).convert("L").point(lambda v: 255 if v > 12 else 0)
    return image.crop(ink.getbbox())


def main(project, folder):
    out = ROOT / "assets" / "projects" / project
    out.mkdir(parents=True, exist_ok=True)
    cuts = CUTS[project]
    with tempfile.TemporaryDirectory() as temp:
        for suffix, dpi, widest in (("", 100, 1900), ("-z", 200, 4000)):
            sheets = {n: page(Path(folder) / f"{n}.pdf", dpi, temp) for n in {c[0] for c in cuts.values()}}
            for name, (panel, box, blanks) in cuts.items():
                if box is None and not suffix:
                    image = cut(sheets[panel], box, blanks)
                    image.thumbnail((900, 1400), Image.LANCZOS)
                else:
                    image = cut(sheets[panel], box, blanks)
                    image.thumbnail((widest, 5200), Image.LANCZOS)
                path = out / f"{name}{suffix}.webp"
                image.save(path, "WEBP", quality=80, method=6)
                print(f"{path.relative_to(ROOT)}  {image.width}×{image.height}  {path.stat().st_size // 1024} kB")


if __name__ == "__main__":
    main(*sys.argv[1:3])
