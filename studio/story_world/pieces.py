"""Optional ready-made objects, listed openly to the author. Each is only a list of the same shapes the author can write directly.

A piece never picks where it stands, its light, its colour or whether it is used at all.
"""
from __future__ import annotations

import math
import random
from typing import Any, Callable

Part = dict[str, Any]
LEATHERS = ([.62, .20, .11], [.30, .17, .09], [.20, .28, .16], [.16, .20, .34], [.55, .38, .18], [.42, .09, .08], [.75, .60, .38], [.24, .14, .10])


def _line(points: list[list[float]], radius: Any, material: str) -> Part:
    return {"shape": "line", "material": material, "radius": radius, "points": points}


def _turned(at: list[float], profile: list[list[float]], material: str, **more: Any) -> Part:
    return {"shape": "turned", "material": material, "at": at, "profile": profile, **more}


def _box(at: list[float], half: list[float], material: str = "wood", **more: Any) -> Part:
    return {"shape": "box", "material": material, "at": at, "half": half, **more}


def flame(d: Part, r: random.Random) -> list[Part]:
    h = d.get("height", .1)
    w = h * .2
    tint = [.10, .075, .04] if h > .2 else [.17, .13, .08]
    return [_turned([0, 0, 0], [[0, 0], [w, h * .22], [w * .62, h * .6], [0, h]], "flame", tint=tint, smooth=True, sides=12)]


def _flame(at: list[float], height: float) -> Part:
    return {"shape": "piece", "name": "flame", "at": at, "height": height}


def tent(d: Part, r: random.Random) -> list[Part]:
    c = d.get("color", [.85, .62, .42])
    length, half, top = 2.9, 2.1, 2.35
    out = [_line([[x, 0, 0], [x, top + .12, 0]], .045, "pole") for x in (-1.9, 0, 1.9)]
    low, mid, end = ([v * k for v in c] for k in (.8, 1, .72))
    for s in (-1, 1):
        roof = [[-length, 1.02, s * half], [length, 1.02, s * half], [-length * .97, top, 0], [length * .97, top, 0]]
        if s < 0:
            roof = [roof[1], roof[0], roof[3], roof[2]]
        out.append({"shape": "sheet", "material": "canvas", "tint": mid, "corners": roof, "sag": .22, "billow": -.10, "wrinkle": .17})
        foot, left = s * (half + .28), -length
        side = [[left, 0, foot], [-1.0, 0, s * (half + .25)], [left, 1.04, s * half], [-1.25, 1.0, s * half]] if s > 0 and d.get("open") else \
            [[left, 0, foot], [length, 0, foot], [left, 1.04, s * half], [length, 1.04, s * half]]
        out.append({"shape": "sheet", "material": "canvas", "tint": low, "corners": side, "wrinkle": .16})
        out.append({"shape": "sheet", "material": "canvas", "tint": end, "wrinkle": .12,
                    "corners": [[s * length, 0, -half * 1.1], [s * length, 0, half * 1.1], [s * length * .98, top - .05, -.06], [s * length * .98, top - .05, .06]]})
        for x in (-2.7, -.9, .9, 2.7):
            out.append(_line([[x, 1.03, s * half], [x * 1.06, .5, s * (half + .95)], [x * 1.1, 0, s * (half + 1.75)]], .012, "rope"))
            out.append(_line([[x * 1.1, -.05, s * (half + 1.72)], [x * 1.11, .16, s * (half + 1.82)]], .02, "pole"))
    return out


def lantern(d: Part, r: random.Random) -> list[Part]:
    out = [_turned([0, 0, 0], [[0, 0], [.085, 0], [.085, .03], [.06, .045], [.06, .06], [0, .06]], "brass"),
           _turned([0, .25, 0], [[0, 0], [.08, 0], [.07, .03], [.03, .07], [.012, .10], [0, .10]], "brass"),
           {"shape": "ring", "material": "iron", "at": [0, .385, 0], "radius": .04, "thick": .005, "tilt_x": 90}, _flame([0, .075, 0], .10)]
    for i in range(6):
        a = i * math.pi / 3
        out.append(_line([[.07 * math.cos(a), .05, .07 * math.sin(a)], [.07 * math.cos(a), .26, .07 * math.sin(a)]], .0045, "brass"))
    return out


def campfire(d: Part, r: random.Random) -> list[Part]:
    out = []
    for i in range(11):
        a, s = i * .571 + r.random() * .2, .11 + .05 * r.random()
        out.append({"shape": "rock", "material": "stone", "tint": [.7, .68, .66], "at": [.44 * math.cos(a), .03, .44 * math.sin(a)], "half": [s, s * .8, s], "seed": i})
    for i in range(6):
        a = i * 1.05 + .3 * r.random()
        out.append(_line([[.36 * math.cos(a), .03, .36 * math.sin(a)], [.05 * math.cos(a + 2), .20, .05 * math.sin(a + 2)]], [.04, .028], "old_wood"))
    for i in range(7):
        q = .10 * r.random()
        out.append(_flame([q * math.cos(i * .9), .05 + .04 * r.random(), q * math.sin(i * .9)], .26 + .24 * r.random()))
    return out


def sack(d: Part, r: random.Random) -> list[Part]:
    return [_turned([0, 0, 0], [[0, 0], [.26, .02], [.31, .20], [.24, .42], [.07, .50], [.09, .57], [0, .56]], "wool", tint=d.get("color", [3.6, 2.6, 1.7]), smooth=True, sides=18)]


def jar(d: Part, r: random.Random) -> list[Part]:
    return [_turned([0, 0, 0], [[0, 0], [.11, 0], [.21, .20], [.20, .38], [.09, .50], [.085, .57], [.12, .61], [.09, .61], [0, .55]], "plaster", tint=d.get("color", [.85, .52, .36]), smooth=True, sides=28)]


def chest(d: Part, r: random.Random) -> list[Part]:
    return [_box([0, .22, 0], [.45, .22, .27]), _box([0, .47, 0], [.47, .035, .29]),
            *(_box([x, .24, 0], [.03, .245, .28], "brass") for x in (-.3, .3))]


def bookcase(d: Part, r: random.Random) -> list[Part]:
    w, h, depth, rows = d.get("width", 2.1), d.get("height", 3.1), .34, 7
    out = [_box([0, h / 2, -depth / 2 + .02], [w / 2, h / 2, .015], "panel"), _box([0, h + .05, 0], [w / 2 + .08, .05, depth / 2 + .06])]
    out += [_box([s * w / 2, h / 2, 0], [.045, h / 2, depth / 2 + .02]) for s in (-1, 1)]
    step = h / rows
    for i in range(rows):
        y, x = i * step + .03, -w / 2 + .06
        out.append(_box([0, y, 0], [w / 2, .018, depth / 2]))
        while x < w / 2 - .09:
            q = r.random()
            if q < .06:
                x += .10 + .18 * r.random()
                continue
            if q < .16:
                top = y + .018
                for _ in range(r.choice([2, 3, 4])):
                    t = .02 + .018 * r.random()
                    out.append(_box([min(x + .12, w / 2 - .15), top + t, .02], [.11, t, .12], "leather", tint=r.choice(LEATHERS), turn=7 * (r.random() - .5)))
                    top += 2 * t
                x += .27
                continue
            t, tall = .014 + .020 * r.random(), (step - .07) * (.66 + .32 * r.random()) / 2
            out.append(_box([x + t, y + .018 + tall, .03 + .02 * r.random()], [t, tall, .115], "leather", tint=r.choice(LEATHERS)))
            x += 2 * t + .004
    return out


def scrolls(d: Part, r: random.Random) -> list[Part]:
    out = []
    for i in range(max(1, min(12, int(d.get("count", 7))))):
        a, x, y, z = .25 * (r.random() - .5), (i % 4) * .062 - .09, .03 + (i // 4) * .052, .02 * (r.random() - .5)
        out.append({**_line([[x - .2 * math.sin(a), y, z - .2], [x + .2 * math.sin(a), y, z + .2]], .026, "plaster"), "tint": [1.35, 1.2, .92]})
    return out


def candle(d: Part, r: random.Random) -> list[Part]:
    h = d.get("height", .16)
    return [_turned([0, 0, 0], [[0, 0], [.065, 0], [.065, .010], [.022, .018], [.018, .05], [.03, .06], [0, .06]], "brass"),
            _turned([0, .058, 0], [[0, 0], [.014, 0], [.0145, h * .5], [.014, h * .96], [.009, h], [0, h * .97]], "ceramic", tint=[1.15, 1.02, .8], smooth=True, sides=18),
            _flame([0, .060 + h, 0], .052)]


PIECES: dict[str, tuple[Callable[[Part, random.Random], list[Part]], str]] = {
    "flame": (flame, "height; only the visible flame"), "campfire": (campfire, "1 m wide, burning"), "candle": (candle, "height; burning"),
    "lantern": (lantern, "0.4 m tall, burning"), "tent": (tent, "5.8 x 4.2 x 2.4 m, color, open:true shows the inside on its +z side"),
    "bookcase": (bookcase, "width, height, full of books, front faces +z"), "scrolls": (scrolls, "count, a small pile"), "chest": (chest, "0.9 m wide"),
    "sack": (sack, "0.55 m tall, color"), "jar": (jar, "0.6 m tall, color"),
}
