# PROTOTYPE（#100 Codex 美術管線試作）——拋棄式腳本，不進 main。
# 用法：uvx --with pillow python art-prototype/process.py
from pathlib import Path
from PIL import Image, ImageFilter

ROOT = Path(__file__).parent
RAW, OUT = ROOT / "raw", ROOT / "out"
OUT.mkdir(exist_ok=True)
STATES = [("idle", 0, 2), ("walk", 2, 4), ("attack", 6, 3), ("death", 9, 3)]
OUTLINE = (40, 26, 30, 255)


def key_magenta(img):
    img = img.convert("RGBA")
    px = img.load()
    for y in range(img.height):
        for x in range(img.width):
            r, g, b, a = px[x, y]
            if r > 170 and b > 170 and g < 110:
                px[x, y] = (0, 0, 0, 0)
    return img


def cells(img, cols, rows):
    w, h = img.width / cols, img.height / rows
    return [[img.crop((round(c * w), round(r * h), round((c + 1) * w), round((r + 1) * h))) for c in range(cols)] for r in range(rows)]


def union_bbox(frames):
    boxes = [f.getbbox() for f in frames if f.getbbox()]
    return (min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes))


def shrink(frames, height):
    box = union_bbox(frames)
    out = []
    for f in frames:
        f = f.crop(box)
        w = max(1, round(f.width * height / f.height))
        f = f.resize((w, height), Image.LANCZOS)
        a = f.getchannel("A").point(lambda v: 255 if v > 110 else 0)
        f.putalpha(a)
        out.append(f)
    return out


def palette_from(frames, n):
    w = sum(f.width for f in frames)
    h = max(f.height for f in frames)
    strip = Image.new("RGB", (w, h), (0, 0, 0))
    x = 0
    for f in frames:
        strip.paste(f.convert("RGB"), (x, 0), f)
        x += f.width
    return strip.quantize(colors=n, method=Image.Quantize.MEDIANCUT)


def apply_palette(f, pal):
    rgb = f.convert("RGB").quantize(palette=pal, dither=Image.Dither.NONE).convert("RGBA")
    rgb.putalpha(f.getchannel("A"))
    return rgb


def outline(f):
    pad = Image.new("RGBA", (f.width + 2, f.height + 2), (0, 0, 0, 0))
    pad.paste(f, (1, 1))
    grown = pad.getchannel("A").filter(ImageFilter.MaxFilter(3))
    base = Image.new("RGBA", pad.size, OUTLINE)
    base.putalpha(grown)
    base.alpha_composite(pad)
    return base


def sheet(name, cols, rows, height):
    grid = cells(key_magenta(Image.open(RAW / name)), cols, rows)
    return [shrink(row, height) for row in grid]


rat = sheet("rat-sheet.png", 12, 2, 36)
hero = sheet("hero-south.png", 12, 1, 54)
turn = sheet("hero-turnaround.png", 5, 1, 54)
sprite_frames = [f for rows in (rat, hero, turn) for row in rows for f in row]
pal = palette_from(sprite_frames, 32)
pal.save(OUT / "palette.png")
fix = lambda rows: [[outline(apply_palette(f, pal)) for f in row] for row in rows]
rat, hero, turn = fix(rat), fix(hero), fix(turn)

tiles = {}
for ground in ("meadow", "mine", "temple"):
    raw = cells(Image.open(RAW / f"tiles-{ground}.png").convert("RGBA"), 4, 1)[0]
    raw[3] = key_magenta(raw[3])
    side = min(raw[0].size)
    sq = [t.crop(((t.width - side) // 2, (t.height - side) // 2, (t.width + side) // 2, (t.height + side) // 2)) for t in raw]
    small = [t.resize((32, 32), Image.LANCZOS) for t in sq]
    gp = palette_from(small, 16)
    tiles[ground] = [apply_palette(t, gp) for t in small]


def gif(frames, path, scale, ms):
    w = max(f.width for f in frames) * scale
    h = max(f.height for f in frames) * scale
    out = []
    for f in frames:
        bg = Image.new("RGBA", (w, h), (120, 150, 100, 255))
        big = f.resize((f.width * scale, f.height * scale), Image.NEAREST)
        bg.alpha_composite(big, ((w - big.width) // 2, h - big.height))
        out.append(bg.convert("RGB"))
    out[0].save(path, save_all=True, append_images=out[1:], duration=ms, loop=0)


for label, rows in (("rat-front", rat[0]), ("rat-back", rat[1]), ("hero-south", hero[0])):
    for state, start, count in STATES:
        gif(rows[start:start + count], OUT / f"{label}-{state}.gif", 4, 220 if state == "walk" else 300)


def scene(ground, sprites, path, zoom):
    W, H = 480, 160
    canvas = Image.new("RGBA", (W, H))
    t = tiles[ground]
    for y in range(0, H, 32):
        for x in range(0, W, 32):
            canvas.alpha_composite(t[(x // 32 + y // 32 * 3) % 3], (x, y))
    canvas.alpha_composite(t[3], (420, 16))
    x = 24
    for s in sprites:
        canvas.alpha_composite(s, (x, 120 - s.height))
        x += s.width + 10
    canvas.resize((W * zoom, H * zoom), Image.NEAREST).save(path)


lineup = turn[0] + [hero[0][7], rat[0][0], rat[1][0], rat[0][7], rat[0][11]]
for ground in tiles:
    scene(ground, lineup, OUT / f"scene-{ground}.png", 2)

sheet_img = Image.new("RGBA", (12 * 60, 3 * 60))
for r, row in enumerate(rat + hero):
    for c, f in enumerate(row):
        sheet_img.alpha_composite(f, (c * 60, r * 60 + 60 - f.height))
sheet_img.resize((sheet_img.width * 2, sheet_img.height * 2), Image.NEAREST).save(OUT / "atlas-preview.png")
