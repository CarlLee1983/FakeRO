"""Original inventory pixel art. Run with Python 3 + Pillow to rebuild the atlas."""

from pathlib import Path
import json

from PIL import Image, ImageDraw, ImageFilter

CELL = 24
COLUMNS = 8
OUTLINE = "#220B20"
METAL = ("#72805B", "#B1AA7D", "#E8DFA9")
IRON = ("#5B6047", "#98A56F", "#D6D698")
BRASS = ("#8C6454", "#CDAC8C", "#F5EEC7")
LEATHER = ("#642933", "#AB5B4A", "#E58F66")
CLOTH = ("#8C6454", "#D9B38B", "#F5EEC7")
LEAF = ("#5B6047", "#86A369", "#D6D698")
TIDE = ("#412A31", "#7D8F61", "#BDC484")
EMPTY = ("#412A31", "#5B6047", "#72805B")


def draw_icon(shape, colors, socket=False):
    dark, mid, light = colors
    image = Image.new("RGBA", (CELL, CELL))
    d = ImageDraw.Draw(image)

    def polygon(points, color=mid):
        d.polygon(points, fill=color)

    def line(points, color=light, width=1):
        d.line(points, fill=color, width=width)

    def rect(bounds, color=mid):
        d.rectangle(bounds, fill=color)

    if shape in ("knife", "dagger", "sword", "greatsword", "spear", "axe", "hammer"):
        line([(4, 19), (14, 9)], "#8C6454", 4)
        line([(4, 18), (13, 9)], "#C3A685")
        if shape == "knife":
            polygon([(8, 13), (10, 15), (17, 10), (20, 5), (18, 5), (14, 8), (10, 9)])
            line([(9, 12), (14, 9), (18, 6)])
        elif shape == "dagger":
            polygon([(8, 13), (12, 15), (20, 6), (20, 3), (17, 4), (11, 8)])
            polygon([(10, 13), (17, 6), (20, 4), (19, 7), (12, 15)], dark)
            line([(10, 12), (14, 8), (19, 4)])
            line([(7, 12), (12, 17)], "#E58F66", 2)
        elif shape == "sword":
            polygon([(8, 13), (11, 16), (19, 8), (21, 3), (16, 5)])
            polygon([(10, 15), (20, 5), (19, 8), (11, 16)], dark)
            line([(9, 13), (17, 5), (20, 4)])
            line([(6, 12), (12, 18)], "#E58F66", 2)
        elif shape == "greatsword":
            polygon([(6, 12), (12, 17), (19, 10), (21, 3), (14, 4)])
            polygon([(11, 15), (20, 5), (19, 10), (12, 17)], dark)
            line([(7, 12), (15, 5), (19, 4)])
            line([(6, 12), (12, 18)], "#CDAC8C", 2)
        elif shape == "spear":
            polygon([(11, 10), (14, 13), (19, 9), (21, 3), (15, 5)])
            polygon([(13, 11), (20, 4), (19, 8), (15, 13)], dark)
            line([(13, 10), (20, 4)])
            line([(11, 11), (14, 14)], "#EDCDA2", 2)
        elif shape == "axe":
            polygon([(8, 5), (13, 4), (15, 5), (19, 3), (21, 5), (20, 12), (16, 16), (13, 12), (9, 12), (7, 9)])
            polygon([(14, 7), (19, 4), (20, 5), (19, 12), (16, 15), (15, 11)], dark)
            line([(20, 6), (19, 11), (16, 14)])
            line([(8, 6), (12, 5)])
        else:
            polygon([(9, 5), (14, 3), (21, 9), (19, 13), (16, 15), (9, 10)])
            polygon([(13, 4), (19, 9), (17, 13), (16, 14), (10, 10), (10, 7)], dark)
            line([(10, 6), (14, 4), (20, 9)])
            line([(18, 9), (16, 13)])
        line([(4, 18), (6, 20)], "#D9B38B", 2)
    elif shape == "cap":
        polygon([(4, 15), (5, 10), (8, 6), (12, 4), (17, 5), (20, 9), (20, 16), (13, 19), (7, 18)])
        polygon([(13, 7), (18, 7), (19, 11), (19, 16), (13, 18), (7, 17)], dark)
        line([(5, 14), (8, 8), (12, 5), (16, 6)])
        line([(5, 15), (11, 17), (19, 15)], light, 2)
    elif shape == "helm":
        polygon([(4, 15), (5, 8), (8, 5), (13, 3), (17, 5), (20, 8), (20, 18), (16, 20), (14, 15), (10, 15), (7, 20)])
        polygon([(13, 5), (18, 7), (20, 12), (19, 17), (16, 19), (15, 14), (11, 13)], dark)
        line([(6, 11), (7, 8), (12, 5), (15, 5)])
        line([(7, 12), (12, 10), (18, 11)], OUTLINE, 2)
        line([(12, 6), (12, 13)], light, 2)
    elif shape in ("clothes", "armor"):
        polygon([(3, 8), (7, 5), (9, 4), (11, 7), (13, 7), (15, 4), (17, 5), (21, 8), (20, 13), (17, 12), (18, 18), (15, 20), (7, 20), (6, 18), (7, 12), (4, 13)])
        polygon([(14, 7), (16, 6), (19, 8), (17, 13), (17, 17), (15, 19), (9, 19), (8, 16)], dark)
        line([(4, 9), (7, 7), (9, 6), (11, 9), (15, 7), (19, 8)])
        if shape == "armor":
            polygon([(8, 11), (12, 9), (16, 11), (15, 16), (12, 18), (9, 16)], mid)
            line([(9, 12), (12, 11), (15, 12)])
        else:
            line([(8, 15), (15, 15)], light, 2)
    elif shape in ("shield", "buckler"):
        if shape == "shield":
            polygon([(4, 6), (11, 3), (19, 6), (20, 12), (17, 17), (12, 21), (7, 18), (4, 14)], light)
            polygon([(6, 7), (11, 5), (17, 7), (18, 12), (15, 16), (12, 19), (8, 16), (6, 13)])
            polygon([(12, 6), (17, 8), (17, 12), (14, 17), (12, 18)], dark)
            rect((10, 9, 12, 13), light)
        else:
            d.ellipse((4, 4, 20, 20), fill=light)
            d.ellipse((6, 6, 18, 18), fill=mid)
            polygon([(12, 7), (17, 9), (18, 13), (16, 16), (12, 17)], dark)
            d.ellipse((10, 9, 14, 14), fill=light)
    elif shape == "mantle":
        polygon([(6, 4), (10, 6), (14, 6), (18, 4), (20, 10), (20, 18), (16, 20), (12, 17), (8, 20), (4, 18), (4, 11)])
        polygon([(13, 8), (17, 6), (18, 8), (19, 16), (16, 18), (12, 16)], dark)
        line([(5, 10), (7, 6), (11, 8), (15, 7), (17, 6)], light, 2)
        rect((11, 9, 13, 10), light)
    elif shape == "boots":
        polygon([(5, 5), (10, 5), (10, 14), (8, 17), (3, 17), (2, 15), (5, 13)])
        polygon([(13, 6), (19, 6), (18, 15), (21, 17), (20, 20), (12, 20), (11, 18), (13, 15)])
        line([(6, 13), (8, 13), (8, 15), (3, 16)], dark, 2)
        line([(15, 15), (18, 15), (20, 18), (12, 19)], dark, 2)
        line([(5, 6), (9, 6)], light, 2)
        line([(13, 7), (18, 7)], light, 2)
    elif shape == "ring":
        d.ellipse((5, 7, 18, 20), fill=mid)
        d.ellipse((8, 10, 15, 17), fill=(0, 0, 0, 0))
        polygon([(12, 2), (16, 6), (12, 10), (8, 6)], light)
        line([(10, 6), (12, 4), (13, 5)], "#E8DFA9")
    elif shape == "potion":
        polygon([(9, 3), (14, 3), (14, 7), (18, 10), (19, 15), (17, 19), (13, 21), (8, 20), (5, 17), (5, 12), (7, 9), (9, 7)], light)
        polygon([(6, 13), (10, 11), (15, 11), (18, 13), (17, 17), (14, 19), (9, 19), (6, 17)], mid)
        polygon([(14, 12), (17, 13), (16, 17), (14, 18), (10, 18)], dark)
        line([(7, 12), (7, 15)])
        rect((8, 3, 15, 5), "#9E866A")
    elif shape == "tail":
        line([(4, 7), (7, 5), (12, 6), (14, 8), (13, 11), (9, 14), (9, 17), (13, 18), (17, 17), (20, 13)], dark, 4)
        line([(4, 6), (7, 4), (12, 5), (14, 7), (12, 11), (9, 14), (10, 16), (14, 17), (18, 15), (20, 12)], mid, 2)
        line([(5, 6), (8, 5), (11, 6)])
    elif shape == "stinger":
        polygon([(6, 6), (9, 3), (13, 4), (18, 8), (18, 13), (16, 17), (11, 20), (12, 14), (9, 11)], light)
        polygon([(10, 6), (14, 6), (17, 9), (17, 13), (13, 18), (14, 12), (10, 10)], mid)
        line([(9, 8), (14, 11), (17, 10)], dark, 2)
    elif shape == "ore":
        polygon([(3, 14), (6, 8), (10, 6), (13, 3), (18, 6), (21, 13), (17, 18), (8, 20), (4, 18)])
        polygon([(11, 10), (17, 7), (20, 13), (16, 17), (8, 18)], dark)
        polygon([(8, 9), (12, 5), (14, 7), (12, 11), (9, 12)], light)
        line([(5, 15), (8, 12)])
    elif shape == "scale":
        polygon([(3, 9), (6, 5), (12, 3), (17, 5), (21, 9), (20, 14), (15, 19), (9, 20), (6, 17)])
        polygon([(6, 14), (12, 8), (17, 7), (20, 10), (17, 16), (13, 18), (8, 18)], dark)
        line([(6, 10), (9, 7), (14, 6), (17, 7)])
        line([(8, 14), (13, 11), (16, 10)])
        line([(11, 17), (16, 14), (18, 12)])
    elif shape == "vestment":
        polygon([(3, 8), (6, 5), (11, 5), (14, 3), (19, 5), (20, 8), (16, 11), (18, 15), (16, 20), (11, 17), (7, 18), (4, 16)])
        polygon([(13, 6), (17, 5), (18, 7), (14, 11), (16, 15), (15, 17), (12, 15), (7, 16), (6, 11)], dark)
        line([(5, 8), (10, 7), (13, 6), (16, 6)])
        line([(7, 13), (10, 11), (13, 13), (15, 13)])
    elif shape == "seal":
        polygon([(6, 5), (17, 5), (20, 9), (20, 17), (16, 20), (7, 20), (3, 16), (3, 9)], light)
        polygon([(7, 7), (16, 7), (18, 10), (18, 16), (15, 18), (8, 18), (5, 15), (5, 10)], mid)
        polygon([(13, 8), (16, 8), (17, 11), (17, 16), (14, 18), (11, 13)], dark)
        line([(8, 15), (8, 10), (12, 8), (15, 10), (15, 15)])
        line([(10, 14), (13, 14)])
    else:  # Cards share a gilded paper frame and have individual marks.
        polygon([(7, 3), (16, 3), (19, 6), (19, 18), (16, 21), (7, 21), (4, 18), (4, 6)], "#EDCDA2")
        rect((6, 5, 17, 18), mid)
        rect((7, 6, 16, 16), dark)
        if shape == "rat-card":
            d.ellipse((8, 9, 15, 14), fill=light)
            rect((10, 7, 13, 9), light)
            rect((13, 10, 14, 10), OUTLINE)
            line([(8, 13), (7, 14), (8, 15)], light)
        elif shape == "beetle-card":
            d.ellipse((9, 8, 14, 15), fill=light)
            line([(11, 8), (11, 14)], dark)
            line([(7, 9), (9, 10), (7, 12)], light)
            line([(16, 9), (14, 10), (16, 12)], light)
        else:
            polygon([(12, 7), (15, 11), (12, 15), (8, 11)], light)
            rect((11, 10, 12, 12), dark)
        line([(9, 18), (14, 18)], "#F5EEC7")

    outlined = Image.new("RGBA", (CELL, CELL), OUTLINE)
    outlined.putalpha(image.getchannel("A").filter(ImageFilter.MaxFilter(3)))
    outlined.alpha_composite(image)
    if socket:
        mark = ImageDraw.Draw(outlined)
        mark.rectangle((17, 17, 22, 22), fill=OUTLINE)
        mark.rectangle((18, 18, 21, 21), fill="#D6D698")
        mark.rectangle((19, 19, 20, 20), fill="#5B6047")
    return outlined


ICONS = {
    "old-blade": ("knife", LEATHER), "short-blade": ("dagger", BRASS),
    "curved-dagger": ("dagger", IRON), "straight-sword": ("sword", BRASS),
    "mine-blade": ("sword", METAL), "thick-back-greatsword": ("greatsword", BRASS),
    "wide-greatsword": ("greatsword", METAL), "wooden-spear": ("spear", CLOTH),
    "iron-spear": ("spear", IRON), "hand-axe": ("axe", BRASS),
    "broad-axe": ("axe", METAL), "wooden-hammer": ("hammer", LEATHER),
    "iron-hammer": ("hammer", IRON), "linen-clothes": ("clothes", CLOTH),
    "leather-cap": ("cap", LEATHER), "leather-armor": ("armor", LEATHER),
    "wooden-shield": ("buckler", CLOTH), "linen-mantle": ("mantle", LEAF),
    "leather-boots": ("boots", LEATHER), "iron-helm": ("helm", IRON),
    "iron-armor": ("armor", IRON), "iron-shield": ("shield", IRON),
    "wool-mantle": ("mantle", LEATHER), "iron-boots": ("boots", METAL),
    "mine-blade-s1": ("sword", METAL), "leather-armor-s1": ("armor", LEATHER),
    "iron-shield-s1": ("shield", IRON), "tide-blade": ("sword", TIDE),
    "rat-tail": ("tail", LEATHER), "bee-stinger": ("stinger", BRASS),
    "ore": ("ore", METAL), "tide-guard-scale": ("scale", TIDE),
    "priest-vestment": ("vestment", LEAF), "gatekeeper-seal": ("seal", BRASS),
    "red-potion": ("potion", ("#83363B", "#C8674D", "#F5EEC7")),
    "grass-rat-card": ("rat-card", LEAF), "ore-beetle-card": ("beetle-card", LEATHER),
    "tide-priest-card": ("priest-card", TIDE),
    "slot-weapon": ("sword", EMPTY), "slot-head": ("helm", EMPTY),
    "slot-armor": ("armor", EMPTY), "slot-shield": ("shield", EMPTY),
    "slot-garment": ("mantle", EMPTY), "slot-shoes": ("boots", EMPTY),
    "slot-accessory": ("ring", EMPTY),
}


def build():
    directory = Path(__file__).parent
    rows = (len(ICONS) + COLUMNS - 1) // COLUMNS
    atlas = Image.new("RGBA", (COLUMNS * CELL, rows * CELL))
    frames = {}
    for index, (item_id, (shape, colors)) in enumerate(ICONS.items()):
        x, y = (index % COLUMNS) * CELL, (index // COLUMNS) * CELL
        atlas.alpha_composite(draw_icon(shape, colors, item_id.endswith("-s1")), (x, y))
        frames[item_id] = [x, y]
    atlas.save(directory / "inventory-icons.png", optimize=True)
    entries = [f'  "{item_id}": {json.dumps(frame)}' for item_id, frame in frames.items()]
    (directory / "inventory-icons.json").write_text("{\n" + ",\n".join(entries) + "\n}\n")


if __name__ == "__main__":
    build()
