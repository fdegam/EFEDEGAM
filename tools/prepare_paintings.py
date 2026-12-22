"""Turns pieces of paintings into 3D scans (colour and relief) for the Modulor.

    python3 tools/prepare_paintings.py CARPETA_DE_ORIGINALES MODELO.onnx

The originals are photographs of public-domain works of the Museo del Prado,
from Wikimedia Commons (only files marked as public domain). They and the
model stay out of the repository. The model estimates the relief: Depth
Anything V2 Small (Apache 2.0), huggingface.co/onnx-community/depth-anything-v2-small.
Needs numpy, pillow, opencv-python-headless and onnxruntime.

Each piece gives assets/paintings/<id>.webp (colour; alpha, what was
scanned) and <id>-z.webp (relief, white is near). Their data go to
scripts/paintings.js, which this script writes.

`box` is the area kept (fractions of the picture: left, top, right, bottom);
`cut` (a loose outline) and `joints` are given in that area, in thousandths;
`eyes` and `nose` (its tip), of the heads, likewise;
`near`, how close to the viewer a point must be not to be background (0–1).
"""
import json
import os
import sys

import cv2
import numpy as np
import onnxruntime
from PIL import Image, ImageDraw, ImageFilter

WORKS = [
    {
        "id": "reni-san-sebastian-cabeza", "part": "cabeza",
        "title": "San Sebastián", "author": "Guido Reni", "year": "1617-1619",
        "file": "Reni (San Sebastián).jpg",
        "original": "big_a03.jpg", "box": [0.30, 0.14, 0.60, 0.40],
        "cut": [[290, 230], [400, 170], [530, 165], [680, 225], [800, 290], [880, 380], [890, 500], [860, 640], [800, 745], [745, 820], [620, 880], [490, 850], [400, 740], [330, 660], [290, 590], [225, 470], [212, 380], [235, 300]],
        "joints": [["head", [560, 660], [480, 170]]], "eyes": [[444, 337], [275, 425]], "nose": [370, 455],
        "near": 0.2, "erode": [0.6, -0.6], "size": 1.05,
        "also": {"armR": [0.3, -1], "foreR": [0.1, -1], "handR": [0, -1]},
    },
    {
        "id": "ribera-san-sebastian-cabeza", "part": "cabeza",
        "title": "San Sebastián", "author": "José de Ribera", "year": "1636",
        "file": "Ribera-san sebastian.jpg",
        "original": "big_a01.jpg", "box": [0.52, 0.15, 0.86, 0.42],
        "cut": [[340, 265], [400, 195], [480, 148], [580, 140], [670, 185], [725, 270], [735, 400], [705, 530], [650, 660], [560, 790], [400, 800], [240, 770], [258, 610], [243, 500], [285, 360]],
        "joints": [["head", [480, 640], [590, 145]]], "eyes": [[425, 285], [590, 372]], "nose": [450, 440],
        "near": 0.2, "erode": [0.7, -0.5], "size": 1.05,
        "also": {"armR": [0.3, -1], "foreR": [0.1, -1], "handR": [0, -1]},
    },
    {
        "id": "murillo-san-juanito", "part": "cabeza",
        "title": "San Juan Bautista niño", "author": "Bartolomé Esteban Murillo", "year": "h. 1670",
        "file": "Bartolomé Esteban Perez Murillo - St John the Baptist as a Boy - WGA16373.jpg",
        "original": "big_a00.jpg", "box": [0.38, 0.20, 0.68, 0.46],
        "cut": [[45, 530], [60, 420], [130, 330], [185, 215], [290, 145], [430, 108], [600, 108], [740, 165], [830, 290], [850, 420], [810, 560], [765, 690], [700, 790], [722, 1000], [100, 1000], [50, 860], [90, 740], [105, 650]],
        "joints": [["head", [560, 690], [500, 135]]], "eyes": [[540, 415], [672, 462]], "nose": [625, 485],
        "near": 0.27, "erode": [-0.62, -0.62], "size": 1.05,
        # The raised arm comes down, out of the way of the sphere.
        "also": {"armR": [0.3, -1], "foreR": [0.1, -1], "handR": [0, -1]},
    },
    {
        "id": "ribera-san-sebastian-mano", "part": "mano",
        "title": "San Sebastián", "author": "José de Ribera", "year": "1636",
        "file": "Ribera-san sebastian.jpg",
        "original": "big_a01.jpg", "box": [0.18, 0.0, 0.68, 0.4],
        "cut": [[45, 560], [38, 470], [110, 370], [260, 235], [400, 140], [520, 55], [640, 35], [810, 40], [915, 110], [925, 200], [885, 300], [815, 292], [755, 262], [720, 205], [620, 205], [520, 285], [430, 420], [345, 500], [335, 590], [200, 620]],
        "joints": [["fore", [105, 520], [570, 120]], ["hand", [570, 120], [870, 235]]],
        "body": "right", "also": {"arm*": [-0.55, 0.45]}, "near": 0.42, "erode": [-0.75, -0.55], "size": 1.0, "fray": 0.2, "anchor": [0.27, 0.25],
    },
    {
        "id": "reni-san-sebastian-torso", "part": "torso",
        "title": "San Sebastián", "author": "Guido Reni", "year": "1617-1619",
        "file": "Reni (San Sebastián).jpg",
        "original": "big_a03.jpg", "box": [0.10, 0.14, 0.72, 0.78],
        "cut": [[430, 300], [500, 262], [660, 250], [720, 330], [850, 400], [850, 520], [750, 640], [650, 715], [600, 790], [600, 880], [500, 875], [380, 868], [270, 880], [180, 930], [110, 860], [190, 700], [200, 590], [140, 545], [0, 620], [0, 470], [160, 370], [310, 285]],
        "joints": [["torso", [395, 900], [590, 365]]],
        "near": 0.3, "erode": [-0.35, -0.8], "size": 1.0, "anchor": [0.22, 0.2],
    },
    {
        "id": "ribera-san-sebastian-brazo", "part": "brazo",
        "title": "San Sebastián", "author": "José de Ribera", "year": "1636",
        "file": "Ribera-san sebastian.jpg",
        "original": "big_a01.jpg", "box": [0.12, 0.0, 0.62, 0.46],
        "cut": [[650, 64], [825, 59], [812, 155], [612, 267], [481, 428], [438, 481], [550, 524], [625, 642], [800, 684], [900, 802], [875, 1000], [712, 1000], [688, 888], [538, 791], [388, 695], [288, 578], [188, 460], [212, 396], [375, 246], [538, 139]],
        "joints": [["arm", [775, 738], [231, 471]], ["fore", [231, 471], [681, 107]]],
        "body": "right", "also": {"hand*": [1, -0.1]}, "near": 0.25, "erode": [0.6, -0.7], "size": 1.0, "anchor": [0.1, 0.38],
    },
    {
        "id": "murillo-san-juanito-pierna", "part": "pierna",
        "title": "San Juan Bautista niño", "author": "Bartolomé Esteban Murillo", "year": "h. 1670",
        "file": "Bartolomé Esteban Perez Murillo - St John the Baptist as a Boy - WGA16373.jpg",
        "original": "big_a00.jpg", "box": [0.22, 0.5, 0.72, 1.0],
        "cut": [[244, 323], [312, 273], [406, 297], [412, 417], [398, 542], [400, 667], [406, 792], [338, 821], [278, 776], [306, 688], [328, 646], [281, 521], [250, 417]],
        "joints": [["shin", [331, 344], [362, 698]]],
        "near": 0.2, "erode": [0.2, 0.7], "size": 1.0, "anchor": [0.1, 0.1],
    },
    {
        "id": "murillo-san-juanito-pie", "part": "pie",
        "title": "San Juan Bautista niño", "author": "Bartolomé Esteban Murillo", "year": "h. 1670",
        "file": "Bartolomé Esteban Perez Murillo - St John the Baptist as a Boy - WGA16373.jpg",
        "original": "big_a00.jpg", "box": [0.22, 0.5, 0.72, 1.0],
        "cut": [[306, 667], [406, 667], [431, 771], [500, 719], [512, 688], [588, 698], [598, 776], [619, 800], [625, 849], [578, 898], [500, 892], [388, 860], [331, 821], [275, 776]],
        "joints": [["foot", [412, 818], [600, 849]]],
        "also": {"shin*": [-0.35, -1]}, "near": 0.15, "erode": [0.0, 0.75], "size": 1.0, "fray": 0.36, "anchor": [0.4, -0.2],
    },
    {
        "id": "greco-caballero-mano", "part": "mano",
        "title": "El caballero de la mano en el pecho", "author": "El Greco", "year": "h. 1580",
        "file": "El caballero de la mano en el pecho, by El Greco, from Prado in Google Earth.jpg",
        "original": "big_b00.jpg", "box": [0.14, 0.58, 0.58, 0.86],
        "cut": [[75, 583], [50, 414], [138, 330], [238, 253], [338, 268], [350, 345], [488, 230], [550, 107], [590, 120], [584, 199], [550, 307], [700, 253], [800, 202], [865, 227], [825, 288], [700, 360], [925, 356], [956, 399], [875, 442], [931, 442], [928, 494], [750, 580], [875, 637], [885, 678], [700, 702], [500, 748], [522, 798], [462, 908], [250, 923], [138, 859], [88, 736]],
        "joints": [["hand", [212, 567], [944, 391]]],
        "body": "right", "also": {"arm*": [-0.4, -1], "fore*": [1, 0.35]}, "near": 0.12, "erode": [-0.75, -0.2], "size": 1.0, "fray": 0.2, "anchor": [0.38, 0.12],
    },
    {
        "id": "reni-cleopatra-mano", "part": "mano",
        "title": "Cleopatra", "author": "Guido Reni", "year": "h. 1640",
        "file": "Cleopatra (Reni, Prado).jpg",
        "original": "big_a02.jpg", "box": [0.26, 0.68, 0.56, 0.84],
        "cut": [[0, 263], [112, 182], [225, 141], [400, 121], [538, 152], [700, 182], [759, 212], [752, 287], [600, 364], [750, 404], [919, 430], [916, 489], [650, 515], [750, 586], [885, 642], [878, 701], [700, 691], [588, 651], [650, 768], [760, 808], [752, 863], [625, 832], [512, 721], [300, 606], [0, 586]],
        "joints": [["hand", [112, 404], [912, 455]]],
        "body": "right", "also": {"arm*": [-0.4, -1], "fore*": [1, 0.1]}, "near": 0.05, "erode": [-0.8, 0.1], "size": 1.0, "fray": 0.2, "anchor": [0.36, 0.05],
    },
    {
        "id": "reni-cleopatra-mano-cesta", "part": "mano",
        "title": "Cleopatra", "author": "Guido Reni", "year": "h. 1640",
        "file": "Cleopatra (Reni, Prado).jpg",
        "original": "big_a02.jpg", "box": [0.76, 0.45, 1.0, 0.62],
        "cut": [[94, 411], [238, 358], [375, 289], [538, 256], [650, 256], [725, 201], [850, 205], [988, 222], [988, 274], [875, 277], [988, 358], [988, 414], [875, 384], [988, 502], [978, 548], [875, 495], [800, 457], [831, 677], [762, 647], [700, 490], [538, 490], [500, 536], [640, 575], [644, 658], [500, 667], [312, 651], [212, 606], [125, 746], [50, 746], [48, 518]],
        "joints": [["hand", [200, 457], [981, 381]]],
        "body": "left", "also": {"arm*": [0.4, -1], "fore*": [1, 0.35]}, "near": 0.05, "erode": [-0.75, -0.3], "size": 1.0, "fray": 0.2, "anchor": [0.36, 0.2],
    },
    {
        "id": "reni-san-sebastian-pierna", "part": "pierna",
        "title": "San Sebastián", "author": "Guido Reni", "year": "1617-1619",
        "file": "Reni (San Sebastián).jpg",
        "original": "big_a03.jpg", "box": [0.2, 0.68, 0.72, 1.0],
        "cut": [[362, 312], [425, 249], [525, 199], [625, 210], [725, 288], [812, 413], [872, 545], [875, 654], [825, 771], [750, 872], [712, 997], [462, 997], [512, 748], [588, 685], [475, 592], [425, 514]],
        "joints": [["thigh", [462, 389], [812, 607]]],
        "also": {"shin*": [-0.5, -1]}, "near": 0.12, "erode": [-0.65, -0.4], "size": 1.0, "anchor": [0.3, 0.15],
    },
    {
        "id": "ribera-san-sebastian-torso", "part": "torso",
        "title": "San Sebastián", "author": "José de Ribera", "year": "1636",
        "file": "Ribera-san sebastian.jpg",
        "original": "big_a01.jpg", "box": [0.34, 0.36, 1.0, 0.86],
        "cut": [[219, 0], [412, 0], [425, 143], [600, 91], [738, 143], [812, 260], [831, 403], [775, 494], [681, 429], [625, 403], [619, 558], [550, 727], [500, 831], [512, 935], [375, 1000], [106, 1000], [106, 831], [110, 584], [119, 442], [169, 273], [206, 169]],
        "joints": [["torso", [300, 987], [400, 91]]],
        "near": 0.2, "erode": [0.3, -0.75], "size": 1.0, "anchor": [0.2, 0.15],
    },
    {
        "id": "ribera-san-sebastian-brazo-atado", "part": "brazo",
        "title": "San Sebastián", "author": "José de Ribera", "year": "1636",
        "file": "Ribera-san sebastian.jpg",
        "original": "big_a01.jpg", "box": [0.72, 0.4, 1.0, 0.86],
        "cut": [[125, 10], [230, 15], [418, 100], [543, 180], [595, 290], [591, 430], [720, 430], [752, 520], [825, 610], [950, 700], [919, 800], [814, 870], [752, 1000], [532, 1000], [553, 800], [595, 700], [501, 650], [376, 560], [292, 440], [230, 360], [125, 300], [42, 150]],
        "joints": [["arm", [230, 110], [564, 520]], ["fore", [564, 520], [689, 880]]],
        "body": "left", "also": {"hand*": [0.1, -1]}, "near": 0.2, "erode": [-0.1, -0.7], "size": 1.0, "anchor": [-0.02, 0.12],
    },
    {
        "id": "murillo-san-juanito-brazo", "part": "brazo",
        "title": "San Juan Bautista niño", "author": "Bartolomé Esteban Murillo", "year": "h. 1670",
        "file": "Bartolomé Esteban Perez Murillo - St John the Baptist as a Boy - WGA16373.jpg",
        "original": "big_a00.jpg", "box": [0.28, 0.26, 0.74, 0.62],
        "cut": [[300, 386], [212, 413], [156, 506], [131, 639], [128, 799], [150, 872], [250, 885], [400, 812], [500, 746], [588, 706], [612, 599], [538, 586], [412, 533], [375, 546], [419, 639], [375, 692], [250, 732], [262, 652], [306, 559], [331, 466]],
        "joints": [["arm", [238, 466], [175, 812]], ["fore", [175, 812], [438, 666]]],
        "body": "right", "also": {"hand*": [1, 0.35]}, "near": 0.15, "erode": [0.5, 0.5], "size": 1.0, "fray": 0.4, "anchor": [0.1, -0.2],
    },
]


def smooth(points, rounds=2):
    """Rounds the corners a little (Chaikin), as a pair of scissors does."""
    for _ in range(rounds):
        out = []
        for i, (x, y) in enumerate(points):
            u, v = points[(i + 1) % len(points)]
            out += [(x * 0.8 + u * 0.2, y * 0.8 + v * 0.2), (x * 0.2 + u * 0.8, y * 0.2 + v * 0.8)]
        points = out
    return points


def relief(model, image):
    """Estimated closeness of each pixel, 0–1."""
    w, h = image.size
    k = 770 / max(w, h)
    size = (max(14, round(w * k / 14) * 14), max(14, round(h * k / 14) * 14))
    x = np.asarray(image.resize(size, Image.BICUBIC), np.float32) / 255
    x = (x - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]
    d = model.run(None, {model.get_inputs()[0].name: x.transpose(2, 0, 1)[None].astype(np.float32)})[0].squeeze()
    d = (d - d.min()) / (d.max() - d.min())
    return cv2.resize(d.astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC)


def main(folder, model):
    model = onnxruntime.InferenceSession(model)
    entries = []
    for work in WORKS:
        source = Image.open(os.path.join(folder, work["original"])).convert("RGB")
        w, h = source.size
        l, t, r, b = work["box"]
        piece = source.crop((round(l * w), round(t * h), round(r * w), round(b * h)))
        cut = smooth([(x / 1000 * piece.width, y / 1000 * piece.height) for x, y in work["cut"]])
        outline = Image.new("L", piece.size, 0)
        ImageDraw.Draw(outline).polygon(cut, fill=255)
        near = relief(model, piece)
        solid = ((np.asarray(outline) > 128) & (near > work["near"])).astype(np.uint8)
        # Only the main body: loose bits of background go.
        _, labels, stats, _ = cv2.connectedComponentsWithStats(solid)
        solid = (labels == 1 + stats[1:, cv2.CC_STAT_AREA].argmax()).astype(np.uint8)
        # A scan has a back to turn to: the skin falls away at the outline.
        inside = cv2.distanceTransform(cv2.copyMakeBorder(solid, 1, 1, 1, 1, cv2.BORDER_REPLICATE), cv2.DIST_L2, 5)[1:-1, 1:-1]
        bulge = np.sqrt(np.clip(inside / (np.percentile(inside[solid > 0], 96)), 0, 1))
        inner = near[solid > 0]
        lo, hi = np.percentile(inner, 2), np.percentile(inner, 98)
        # Brush detail: a hint of relief from the light of the painting.
        light = np.asarray(piece.convert("L"), np.float32) / 255
        detail = cv2.GaussianBlur(light, (0, 0), 3) - cv2.GaussianBlur(light, (0, 0), 16)
        z = 0.5 * bulge + 0.42 * np.clip((near - lo) / (hi - lo), 0, 1) + 0.35 * detail
        z = np.clip(z, 0, 1) * 255
        mask = Image.fromarray(solid * 255)
        bounds = mask.getbbox()
        piece.putalpha(mask)
        kept = piece.crop(bounds)
        size = (kept.width, kept.height)
        kept.thumbnail((900, 900), Image.LANCZOS)
        depth = Image.fromarray(z.astype(np.uint8)).crop(bounds)
        depth.thumbnail((360, 360), Image.LANCZOS)
        out = f"assets/paintings/{work['id']}.webp"
        kept.save(out, quality=78, method=6)
        depth.save(out.replace(".webp", "-z.webp"), quality=88, method=6)
        place = lambda p: [
            round((p[0] / 1000 * piece.width - bounds[0]) / size[0], 4),
            round((p[1] / 1000 * piece.height - bounds[1]) / size[1], 4),
        ]
        entry = {k: work[k] for k in ("id", "part", "title", "author", "year")}
        entry.update(
            src=out,
            relief=out.replace(".webp", "-z.webp"),
            source="https://commons.wikimedia.org/wiki/File:" + work["file"].replace(" ", "_"),
            aspect=round(size[0] / size[1], 4),
            joints=[[n, place(a), place(b)] for n, a, b in work["joints"]],
            # Of a head: the frame is cut under the nose and the eyes are scanned finer.
            **({"eyes": [place(e) for e in work["eyes"]], "nose": place(work["nose"])} if "eyes" in work else {}),
            **{k: work[k] for k in ("body", "also", "erode", "size", "anchor", "fray") if k in work},
        )
        entries.append(entry)
        print(work["id"], kept.size, sum(os.path.getsize(entry[k]) for k in ("src", "relief")) // 1024, "KB")
    with open("scripts/paintings.js", "w", encoding="utf-8") as f:
        f.write(
            "/**\n * Pieces of paintings of the Museo del Prado, one part of the body each.\n"
            " * Written by tools/prepare_paintings.py: change them there.\n */\n"
            f"export const paintings = {json.dumps(entries, ensure_ascii=False, indent=2)};\n"
        )


main(*sys.argv[1:3])
