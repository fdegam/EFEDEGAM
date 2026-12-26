"""Cuts the drawings out of a project's presentation sheets into light WebP images.

    python3 tools/prepare_panels.py parasitar CARPETA_CON_LAS_HOJAS [dibujo ...]

The sheets are the numbered panels (4.pdf) or pages already exported (14.png).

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

# Drawing: sheet, box and the captions left out of it (as text on the page),
# in units of a sheet 900 high. A number is a PDF; a name, a PNG, and two of
# them joined by "+", a drawing across two pages. PNG drawings add the width
# they need on the page; "frame" keeps the white around them, so that a row of
# them lines up.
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
    },
    "de-piedra-y-miel": {
        # Whole panels, for the carousel. The tutors' names stay out: only the author's is public.
        "panel-03": ("panel-3", None, [[(546, 871.6), (609, 871.6), (609, 888), (546, 888)]]),
        "panel-08": ("panel-8", None, [[(546, 139.4), (609, 139.4), (609, 155), (546, 155)]]),
        "panel-12": ("panel-12", None, [[(549, 869.2), (611, 869.2), (611, 885), (549, 885)]]),
        "panel-13": ("panel-13", None, []),
        "exterior": ("47", (41, 576, 583.4, 839), [], 1900),
        "gruas": ("14+15", (88, 43, 1198, 855), [
            [(910, 225), (1230, 225), (1230, 412), (910, 412)],
            [(680, 188), (782, 188), (782, 241), (680, 241)],
            [(1140, 34), (1230, 34), (1230, 50), (1140, 50)],
        ], 1900),
        "ruina-ventana": ("4", (43, 499.8, 310, 856), [], 1100),
        "ruina-claustro": ("6", (46, 534.8, 260, 854), [], 1100),
        "axonometria": ("18+19", (178, 60, 1117, 726), [], 1900),
        "seccion": ("panel-13", (8.6, 319.5, 624.5, 479.8), [], 1900),
        "recorrido": ("20", (46, 226, 260, 833), [], 700, "frame"),
        "refectorio": ("23", (46, 47.8, 590, 858.6), [], 1100),
        "axonometria-seccionada": ("37", (46, 245, 577, 855), [], 1100),
        "mosto": ("28", (46, 226, 260, 833), [], 700, "frame"),
        "fermentacion": ("30", (46, 226, 260, 833), [], 700, "frame"),
        "maduracion": ("31", (46, 226, 260, 833), [], 700, "frame"),
        "botella": ("33", (46, 226, 260, 833), [], 700, "frame"),
        "envolvente": ("42", (46, 226, 260, 833), [], 700, "frame"),
        "transversal": ("34", (46, 226, 260, 833), [], 700, "frame"),
        "apiario": ("41", (84.5, 226, 298.5, 833), [], 700, "frame"),
        "forjados": ("41", (327.5, 222, 552.5, 860.2), [], 700, "frame"),
        "cartel": ("1", (153.2, 225.6, 483, 692.4), [], 1100),
    },
}


def page(pdf, dpi, folder):
    out = Path(folder) / f"{pdf.stem}-{dpi}"
    subprocess.run(["pdftoppm", "-r", str(dpi), "-thinlinemode", "solid", "-singlefile", "-png", str(pdf), str(out)], check=True)
    return Image.open(f"{out}.png").convert("RGB")


def pages(names, folder):
    parts = [Image.open(Path(folder) / f"{name}.png").convert("RGB") for name in names.split("+")]
    sheet = Image.new("RGB", (sum(p.width for p in parts), parts[0].height), "white")
    x = 0
    for part in parts:
        sheet.paste(part, (x, 0))
        x += part.width
    return sheet


def cut(sheet, box, blanks, frame=False):
    k = sheet.height / 900
    sheet = sheet.copy()
    draw = ImageDraw.Draw(sheet)
    for shape in blanks:
        draw.polygon([(x * k, y * k) for x, y in shape], fill="white")
    if box is None:
        return sheet
    image = sheet.crop([round(v * k) for v in box])
    if frame:
        return image
    ink = ImageChops.difference(image, Image.new("RGB", image.size, "white")).convert("L").point(lambda v: 255 if v > 12 else 0)
    return image.crop(ink.getbbox())


def main(project, folder, *only):
    out = ROOT / "assets" / "projects" / project
    out.mkdir(parents=True, exist_ok=True)
    cuts = {name: c for name, c in CUTS[project].items() if not only or name in only}
    with tempfile.TemporaryDirectory() as temp:
        for suffix, dpi, widest in (("", 100, 1900), ("-z", 200, 4000)):
            sheets = {
                n: pages(n, folder) if isinstance(n, str) else page(Path(folder) / f"{n}.pdf", dpi, temp)
                for n in {c[0] for c in cuts.values()}
            }
            for name, (panel, box, blanks, *more) in cuts.items():
                if box is None:
                    image = cut(sheets[panel], box, blanks)
                    image.thumbnail((2800, 4000) if suffix else (900, 1400), Image.LANCZOS)
                else:
                    image = cut(sheets[panel], box, blanks, "frame" in more)
                    image.thumbnail((more[0] if more and not suffix else widest, 5200), Image.LANCZOS)
                path = out / f"{name}{suffix}.webp"
                image.save(path, "WEBP", quality=80, method=6)
                print(f"{path.relative_to(ROOT)}  {image.width}×{image.height}  {path.stat().st_size // 1024} kB")


if __name__ == "__main__":
    main(*sys.argv[1:])
