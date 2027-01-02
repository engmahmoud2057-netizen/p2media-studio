"""A place is data an employee writes. This module checks it, reports every mistake at once, and turns it into renderer words.

Nothing here supplies a subject, a place, a light or a camera: what is missing or wrong goes back to the author.
"""
from __future__ import annotations

import math
import random
from typing import Any

try:
    from studio.engines.motion_director_engine import MotionSpecError, _normal
    from studio.story_world.pieces import PIECES
except ImportError:
    from engines.motion_director_engine import MotionSpecError, _normal
    from story_world.pieces import PIECES

MATERIALS = {
    "wood": 3, "pole": 4, "canvas": 5, "rope": 6, "brass": 7, "iron": 8, "ceramic": 10, "barrel_wood": 13, "panel": 14, "floorboards": 15,
    "wool": 16, "flame": 17, "old_wood": 22, "wet_planks": 2, "glass": 24, "tin": 26, "sand": 27, "stone": 28, "plaster": 29, "leather": 30, "carpet": 31,
}
MAX_PARTS, MAX_LIGHTS, MAX_MOVING, MAX_KEYS, MAX_NUMBERS = 6000, 8, 8, 6, 120_000
FLOATING = {"dust": 0, "rain": 1, "snow": 2, "embers": 3}
MAX_REVEALED = 240  # separately appearing pieces in one place
SHAPES = ("box", "wall", "turned", "ring", "line", "sheet", "rock", "ball", "plant", "open_book", "piece", "group", "repeat")
PATTERNS = {"plain": 0, "clouds": 1, "grain": 2, "layers": 3, "cracks": 4, "tiles": 5, "panes": 6}
LANDS = {"dunes": 0, "hills": 1, "mountains": 2, "plain": 3, "craters": 4}
LEAVES = {"broad": 0, "needle": 1, "blade": 2, "frond": 3}
FIRST_RECIPE, MAX_RECIPES, MAX_SCATTERED = 40, 16, 6000

GRAMMAR = """A story_world is a place described as data and filmed by a CPU path tracer: real light, shadow, depth of field, haze. Metres. y is up, ground or floor is y=0. Angles are degrees. Colours are [r,g,b] numbers.
{{"sky":{{"light_from":[x,y,z] (direction TO the sun or moon),"light":RGB (its strength),"top":RGB,"horizon":RGB,"glow":RGB (around the sun),"cloud_lit":RGB,"cloud_shade":RGB,"cloud_cover":0-1,"stars":0-1}},
"air":{{"fog":0-0.12 (0.002 hazy distance, 0.02 thick fog, 0.06 deep water),"fog_height":m,"color":RGB near 1 (tints fog; blue-green for deep water),"mist":0-0.03,"beams":0-0.1,"beam_range":m,"floating":[{{"kind":"dust|rain|snow|embers","amount":0-1,"wind":[x,y,z] m/s}}]}} (real specks in the air: lit by the sun, hidden behind walls),
"inside":{{"window_light":RGB,"fill":RGB}} (only for a closed room),
"sea":{{"height":0.05-0.6,"wind":4-14,"toward":[x,z]}} (water surface at y=0),
"ground":{{"land":"dunes|hills|mountains|plain|craters","height":m,"size":m (width of one hill or peak),"flat_radius":m,"flat_at":[x,y,z] (a calm area at about y=0; the land rises around it),"slope":[x,z] (rise per metre; with sea a negative one makes a shore),"material":NAME,"seed":n}} (land to the horizon; camera heights are then above the land),"tracks":[[x,z],...] (footprints, dunes only),
"materials":{{NAME:SURFACE,...}} your own surfaces, usable by name everywhere a material is asked for,
"scatter":[{{"part":PART standing at [0,0,0],"count":1-4000,"area":{{"at":[x,z],"radius":m}} or {{"at":[x,z],"half":[x,z]}},"size":[smallest,largest],"gap":m between copies,"clump":0-1,"clear":{{"at":[x,z],"radius":m}},"lean":degrees,"wind":0-2,"steep":0-3 (steepest land they stand on),"kinds":1-4 (different individuals),"seed":n}}] (forest, grass, stones, ruins, a city: copies stand on the land and keep out of the camera's way),
"parts":[PART,...],"lights":[{{"at":[x,y,z],"color":RGB,"size":m,"flicker":0-1}}],
"moving":[{{"pivot":[x,y,z],"axis":[x,y,z],"motion":"spin|sway|flutter","speed":n,"amount":radians (sway, flutter),"parts":[PART, positions measured from the pivot]}}],
"reveal":[{{"from":0-1,"to":0-1 (shares of the shot),"parts":[PART,...]}}] - its parts appear one after another between those moments: a line is drawn along its length (a route on a map, a crack, a border), a repeat adds its copies one by one (a growing number, a comparison),
"camera":{{"handheld":0-1,"keys":[{{"at":0-1 (share of the shot),"from":[x,y,z],"look":[x,y,z],"lens":vertical view angle 18-75,"focus":m,"blur":0-0.05}}, 2 to {max_keys} keys, first at 0, last at 1]}},
"grade":{{"exposure":n,"saturation":0-1.5,"contrast":1-1.4,"bloom":0-0.15,"vignette":0-0.8,"gain":RGB near 1,"lift":RGB near 0}}}}
SURFACE {{"dark":RGB,"light":RGB,"pattern":"plain|clouds|grain|layers|cracks|tiles|panes","size":m of one patch, streak, layer, plate, brick or window,"rough":0 mirror-1 matt,"bumps":0-1,"metal":true|false,"see_through":0-1 (leaves, ice, thin cloth),"glow":RGB,"glow_share":0-1 (share of plates, bricks or panes that glow: lava, lit windows; panes are glass in dark set in a wall of light),"top":{{"color":RGB,"from":0-1,"rough":0-1}} (what lies on faces that look up: snow, moss, dust; a higher from keeps it to flatter faces)}}. Colours here are how much light the surface returns, 0-1: fresh snow 0.85, ice 0.5, dry sand 0.45, grass 0.1, leaves [0.05,0.11,0.03], bark 0.1, wet soil 0.05, lava crust 0.02.
PART is an object whose "shape" names one of the kinds below, for example {{"shape":"box","at":[0,1,0],"half":[0.5,1,0.2],"material":"stone","turn":15}}. Every solid shape needs "material"; it may have "tint":RGB multiplier,"turn" about the vertical,"tilt_x","tilt_z". In a repeat or group the material belongs to the inner parts, for example {{"shape":"repeat","at":[0,0,0],"count":8,"turn_step":45,"part":{{"shape":"box","at":[2,1,0],"half":[0.1,1,0.1],"material":"stone"}}}}:
 box(at centre, half:[x,y,z]) | wall(at centre of its bottom edge, length, height, thick, openings:[{{"x": from the centre,"y": bottom above the wall's foot,"w","h"}}]; it runs along x, and in a room its +z side must face the room so light enters through the openings)
 turned(at, profile:[[radius,height],...], sides, smooth) - anything round about an axis: columns, domes, jars, towers | ring(at,radius,thick; flat) | line(points:[[x,y,z],...], radius or [start,end]) - ropes, arches, branches, rails
 ball(at, radius) - planets, domes, fruit | plant(at, height, radius of the stem, material of the stem, branching 0-3 (0: no branches), branches on the stem, angle they leave it at, ratio of a branch to its stem 0.05-0.9, cone 0 round-1 pointed, droop -1-1, wander 0-1, from: share of the stem below the first branch, leaves:{{"kind":"broad|needle|blade|frond","size":m,"count": on each twig,"material":NAME,"angle":degrees}}, seed) - trees, palms (branching 0, from 0.97, frond), grass (branching 0, height 0.05, blade), reeds, coral
 sheet(corners:[a,b,c,d] with a-b the lower and c-d the upper edge, sag, billow, wrinkle) - cloth, sails, paper | rock(at, half:[x,y,z], seed) | open_book(at, scale; 0.34 m wide, title, lines:[up to 8] - only words of approved_text)
 piece(name, at, turn, scale, + its own options) - ready objects, only if the story needs them: {pieces}
 group(at, turn, scale, parts) | repeat(at, count, step:[x,y,z], turn_step, part) - copy i is moved by i*step and turned by i*turn_step about "at"
Any part or light may have "on_ground":true; its y is then measured from the land below it.
Materials and their own look: canvas (pale, light passes through), brass iron tin (metal), stone (0.6 m blocks), plaster (sandy wall), sand, wood panel floorboards old_wood wet_planks barrel_wood pole, ceramic (near white, glossy), leather (grey, give it a tint), wool (dark), carpet (red and gold), rope, glass, flame (glows; add a light at the same place).
Light that reads correctly at exposure 1 to 2: sunset light 7 and sky 0.03-0.1; overcast day light 1.5, top 0.25, horizon 0.5, cloud_lit 1.1, cloud_shade 0.25; moonlight 1, top 0.01, horizon 0.03, cloud_lit 0.03-0.3; sun entering a dark room light 25-35, window_light 2-6, fill 0.05-0.2, beams 0.05; a candle 0.5, a lamp 2, a campfire 7, a large beacon 60+. A light inside a solid is hidden.
It films well: land, water, weather, plants, buildings, rooms, objects, wrecks, planets, and light on all of them. It cannot film a living being, splashing or pouring water, smoke in the shape of a column, or something breaking; if the words need that, show the place before it or what it left. Every copy costs time: dense leaves over the whole frame are the slowest thing to film, so thin out what stands far away."""


def grammar() -> str:
    return GRAMMAR.format(max_keys=MAX_KEYS, pieces="; ".join(f"{k} ({v[1]})" for k, v in PIECES.items()))


class _Compiler:
    def __init__(self, approved_text: str | None) -> None:
        self.approved = None if approved_text is None else f" {_normal(approved_text)} "
        self.problems: list[str] = []
        self.words: list[list[Any]] = []
        self.tints: dict[tuple[float, ...], int] = {}
        self.frame = (0.0, 0.0, 0.0, 0.0, 1.0)  # x, y, z, turn, scale
        self.parts = 0
        self.portals: list[list[Any]] = []
        self.book: dict[str, Any] | None = None
        self.recipes: dict[str, int] = {}
        self.standing = False

    def bad(self, where: str, why: str) -> None:
        if len(self.problems) < 40:
            self.problems.append(f"{where}: {why}")

    def num(self, d: dict[str, Any], key: str, where: str, low: float, high: float, default: float | None = None) -> float:
        value = d.get(key, default)
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
            self.bad(f"{where}.{key}", "needs a number" if value is not None else "is missing")
            return low
        if not low <= value <= high:
            self.bad(f"{where}.{key}", f"{value:g} is outside {low:g} to {high:g}")
        return float(min(high, max(low, value)))

    def vec(self, value: Any, where: str, size: int = 3, low: float = -400, high: float = 400, default: list[float] | None = None) -> list[float]:
        value = default if value is None else value
        if not isinstance(value, (list, tuple)) or len(value) != size:
            self.bad(where, f"needs {size} numbers")
            return [max(0.0, low)] * size
        return [self.num({"v": v}, "v", f"{where}[{i}]", low, high) for i, v in enumerate(value)]

    def obj(self, value: Any, where: str) -> dict[str, Any]:
        if isinstance(value, dict):
            return value
        self.bad(where, "is missing" if value is None else "needs an object")
        return {}

    def items(self, value: Any, where: str, low: int, high: int) -> list[Any]:
        value = [] if value is None else value
        if not isinstance(value, list) or not low <= len(value) <= high:
            self.bad(where, f"needs a list of {low} to {high}")
            return value[:high] if isinstance(value, list) else []
        return value

    def point(self, p: list[float]) -> tuple[float, float, float]:
        x, y, z, turn, k = self.frame
        c, s = math.cos(turn), math.sin(turn)
        return x + k * (p[0] * c + p[2] * s), y + k * p[1], z + k * (p[2] * c - p[0] * s)

    def turned(self, d: dict[str, Any], where: str) -> list[float]:
        turn, tz, tx = (math.radians(self.num(d, k, where, -3600, 3600, 0)) for k in ("turn", "tilt_z", "tilt_x"))
        return [turn + self.frame[3], tz, tx]

    def paint(self, d: dict[str, Any], where: str) -> list[int]:
        name = str(d.get("material") or "")
        known = self.recipes.get(name, MATERIALS.get(name))
        if known is None:
            self.bad(f"{where}.material", f"'{name}' is not one of {', '.join([*self.recipes, *MATERIALS])}; describe it under materials")
        tint = 0
        if d.get("tint") is not None:
            rgb = tuple(round(v, 3) for v in self.vec(d["tint"], f"{where}.tint", low=0, high=6))
            tint = self.tints.setdefault(rgb, len(self.tints) + 1)
        return [28 if known is None else known, tint]

    def recipe(self, name: str, d: Any) -> list[Any]:
        where = f"materials.{name}"
        d = self.obj(d, where)
        unknown = set(d) - {"dark", "light", "pattern", "size", "rough", "bumps", "metal", "see_through", "glow", "glow_share", "top"}
        if unknown:
            self.bad(where, f"unknown keys {', '.join(sorted(unknown))}")
        if str(d.get("pattern", "clouds")) not in PATTERNS:
            self.bad(f"{where}.pattern", f"is not one of {', '.join(PATTERNS)}")
        color = lambda source, key, high, default=None: self.vec(source.get(key), f"{where}.{key}", low=0, high=high, default=default)  # noqa: E731
        light = color(d, "light", 1)
        top = self.obj(d["top"], f"{where}.top") if d.get("top") is not None else None
        over = [0.0, 0.0, 0.0] if top is None else color(top, "color", 1)
        return ["recipe", *color(d, "dark", 1, [v * .6 for v in light]), *light, *color(d, "glow", 60, [0, 0, 0]), *over,
                PATTERNS.get(str(d.get("pattern", "clouds")), 1), self.num(d, "size", where, .002, 400, 1), self.num(d, "rough", where, 0, 1, .7), .04,
                self.num(d, "bumps", where, 0, 1, .3), self.num(d, "see_through", where, 0, 1, 0), self.num(d, "glow_share", where, 0, 1, 1),
                2 if top is None else self.num(top, "from", f"{where}.top", 0, 1, .6), .8 if top is None else self.num(top, "rough", f"{where}.top", 0, 1, .8),
                1 if d.get("metal") is True else 0]

    def inside(self, at: list[float], turn: float, scale: float, parts: list[tuple[str, Any]]) -> None:
        saved = self.frame
        self.frame = (*self.point(at), saved[3] + turn, saved[4] * scale)
        for where, part in parts:
            self.part(part, where)
        self.frame = saved

    def part(self, d: Any, where: str) -> None:
        d = self.obj(d, where)
        if not d or self.parts > MAX_PARTS:
            return
        self.parts += 1
        if self.parts == MAX_PARTS:
            self.bad("parts", f"more than {MAX_PARTS} shapes")
        shape, k = str(d.get("shape") or ""), self.frame[4]
        where = f"{where}({shape})"
        if shape not in SHAPES:
            self.bad(where, f"shape is not one of {', '.join(SHAPES)}")
            return
        if d.get("on_ground") is True and not self.standing:
            x, _, z = self.point(self.vec(d.get("at"), f"{where}.at", default=[0, 0, 0]))
            self.standing = True
            self.words.append(["stand", x, z])
            self.part({**d, "on_ground": False}, where.rsplit("(", 1)[0])
            self.words.append(["stood"])
            self.standing = False
            return
        at = self.vec(d.get("at"), f"{where}.at", default=[0, 0, 0])
        turn = math.radians(self.num(d, "turn", where, -3600, 3600, 0))
        if shape in ("piece", "group"):
            scale = self.num(d, "scale", where, .05, 20, 1)
            if shape == "group":
                inner = self.items(d.get("parts"), f"{where}.parts", 1, 200)
            elif d.get("name") in PIECES:
                clean = dict(d)
                for key in ("width", "height"):
                    if key in d:
                        clean[key] = self.num(d, key, where, .02, 8)
                if "count" in d:
                    clean["count"] = self.num(d, "count", where, 1, 12)
                if "color" in d:
                    clean["color"] = self.vec(d["color"], f"{where}.color", low=0, high=6)
                inner = PIECES[d["name"]][0](clean, random.Random(str(d.get("seed", self.parts))))
            else:
                self.bad(f"{where}.name", f"is not one of {', '.join(PIECES)}")
                return
            self.inside(at, turn, scale, [(f"{where}[{i}]", p) for i, p in enumerate(inner)])
            return
        if shape == "repeat":
            count, step = int(self.num(d, "count", where, 1, 200)), self.vec(d.get("step"), f"{where}.step", default=[0, 0, 0])
            turn_step, first, saved = math.radians(self.num(d, "turn_step", where, -360, 360, 0)), math.radians(self.num(d, "start_turn", where, -72000, 72000, 0)), len(self.problems)
            for i in range(count):
                self.inside([a + i * s for a, s in zip(at, step)], turn + first + i * turn_step, 1, [(where, d.get("part"))])
                if len(self.problems) > saved:
                    break  # one copy is enough to report
            return
        if shape == "wall":
            self.wall(d, at, turn, where)
            return
        if shape == "open_book":
            title, lines = str(d.get("title") or "").strip(), [str(x).strip() for x in self.items(d.get("lines"), f"{where}.lines", 0, 8)]
            for text in filter(None, [title, *lines]):
                if self.approved is not None and f" {_normal(text)} " not in self.approved:
                    self.bad(where, f"'{text[:40]}' is not in approved_text")
            if self.book is None:
                self.book = {"title": title, "lines": lines}
            self.words.append(["book", *self.point(at), turn + self.frame[3], k * self.num(d, "scale", where, .2, 20, 1)])
            return
        paint = self.paint(d, where)
        if shape == "ball":
            self.words.append(["ball", *paint, *self.point(at), k * self.num(d, "radius", where, .002, 400)])
        elif shape == "plant":
            self.plant(d, at, paint, where)
        elif shape == "box":
            half = [k * v for v in self.vec(d.get("half"), f"{where}.half", low=.0005, high=200)]
            self.words.append(["box", *paint, *self.point(at), *half, *self.turned(d, where)])
        elif shape == "rock":
            half = [k * v for v in self.vec(d.get("half"), f"{where}.half", low=.005, high=200)]
            self.words.append(["rock", *paint, *self.point(at), *half, self.num(d, "seed", where, 0, 9999, 1)])
        elif shape == "turned":
            profile = [self.vec(p, f"{where}.profile", 2, -200, 200) for p in self.items(d.get("profile"), f"{where}.profile", 2, 40)]
            if len(profile) < 2:
                return
            if any(p[0] < 0 for p in profile):
                self.bad(f"{where}.profile", "a radius is negative")
            sides = int(self.num(d, "sides", where, 3, 96, 32))
            self.words.append(["lathe", *paint, *self.point(at), *self.turned(d, where), -sides if d.get("smooth") else sides, len(profile),
                               *(k * v for p in profile for v in p)])
        elif shape == "ring":
            self.words.append(["torus", *paint, *self.point(at), k * self.num(d, "radius", where, .002, 200), k * self.num(d, "thick", where, .0005, 20), *self.turned(d, where)])
        elif shape == "line":
            points = [self.point(self.vec(p, f"{where}.points")) for p in self.items(d.get("points"), f"{where}.points", 2, 60)]
            radius = d.get("radius")
            ends = self.vec(radius if isinstance(radius, list) else [radius, radius], f"{where}.radius", 2, .0005, 20)
            self.words.append(["tube", *paint, k * ends[0], k * ends[1], len(points), *(v for p in points for v in p)])
        elif shape == "sheet":
            corners = [self.point(self.vec(p, f"{where}.corners")) for p in self.items(d.get("corners"), f"{where}.corners", 4, 4)]
            if len(corners) == 4:
                self.words.append(["cloth", *paint, *(v for p in corners for v in p), k * self.num(d, "sag", where, -5, 5, 0),
                                   k * self.num(d, "billow", where, -10, 10, 0), k * self.num(d, "wrinkle", where, 0, 1, .05)])

    def plant(self, d: dict[str, Any], at: list[float], stem: list[int], where: str) -> None:
        k = self.frame[4]
        leaves = self.obj(d.get("leaves"), f"{where}.leaves") if d.get("leaves") is not None else {}
        leaf = self.paint({"material": leaves.get("material") or d.get("material"), "tint": leaves.get("tint")}, f"{where}.leaves") if leaves else stem
        if leaves and str(leaves.get("kind")) not in LEAVES:
            self.bad(f"{where}.leaves.kind", f"is not one of {', '.join(LEAVES)}")
        self.words.append(["plant", *stem, *self.point(at), k * self.num(d, "height", where, .01, 80), k * self.num(d, "radius", where, .0003, 6),
                           int(self.num(d, "branching", where, 0, 3, 2)), int(self.num(d, "branches", where, 1, 90, 9)), self.num(d, "angle", where, 0, 150, 50),
                           self.num(d, "droop", where, -1, 1, 0), self.num(d, "wander", where, 0, 1, .25), self.num(d, "from", where, 0, .99, .3),
                           self.num(d, "ratio", where, .05, .9, .45), self.num(d, "cone", where, 0, 1, 0), *leaf, LEAVES.get(str(leaves.get("kind")), 0),
                           k * self.num(leaves, "size", f"{where}.leaves", .003, 12, .1), int(self.num(leaves, "count", f"{where}.leaves", 0, 200, 0)),
                           self.num(leaves, "angle", f"{where}.leaves", 0, 170, 50), int(self.num(d, "seed", where, 0, 9999, 1))])

    def scatter(self, d: Any, where: str) -> int:
        d = self.obj(d, where)
        unknown = set(d) - {"part", "count", "area", "size", "gap", "clump", "clear", "lean", "wind", "steep", "kinds", "seed"}
        if unknown:
            self.bad(where, f"unknown keys {', '.join(sorted(unknown))}")
        count, kinds = int(self.num(d, "count", where, 1, 4000)), int(self.num(d, "kinds", where, 1, 4, 3))
        area, clear = self.obj(d.get("area"), f"{where}.area"), d.get("clear") or {"at": [0, 0], "radius": 0}
        half = self.vec(area["half"], f"{where}.area.half", 2, .1, 400) if area.get("half") is not None else [self.num(area, "radius", f"{where}.area", .1, 400), 0]
        size = self.vec(d.get("size"), f"{where}.size", 2, .05, 20, [.75, 1.25])
        seed = int(self.num(d, "seed", where, 0, 9999, 1))
        clear = self.obj(clear, f"{where}.clear")
        self.words.append(["scatter", *self.vec(area.get("at"), f"{where}.area.at", 2, default=[0, 0]), *half, count, min(size), max(size),
                           math.radians(self.num(d, "lean", where, 0, 60, 3)), self.num(d, "clump", where, 0, 1, 0),
                           *self.vec(clear.get("at"), f"{where}.clear.at", 2, default=[0, 0]), self.num(clear, "radius", f"{where}.clear", 0, 400, 0),
                           self.num(d, "gap", where, 0, 60, 0), self.num(d, "steep", where, 0, 9, .8), self.num(d, "wind", where, 0, 2, 0), seed, kinds])
        part, self.standing = self.obj(d.get("part"), f"{where}.part"), True
        for i in range(kinds):
            saved = len(self.problems)
            if i:
                self.words.append(["variant"])
            self.part(_individual(part, i), f"{where}.part")
            if len(self.problems) > saved:
                break  # one individual is enough to report
        self.words.append(["scattered"])
        self.standing = False
        return count

    def wall(self, d: dict[str, Any], at: list[float], turn: float, where: str) -> None:
        length, height = self.num(d, "length", where, .1, 300), self.num(d, "height", where, .1, 200)
        thick = self.num(d, "thick", where, .005, 20, .2)
        holes = []
        for i, o in enumerate(self.items(d.get("openings"), f"{where}.openings", 0, 24)):
            o, name = self.obj(o, f"{where}.openings[{i}]"), f"{where}.openings[{i}]"
            w, h = self.num(o, "w", name, .005, length), self.num(o, "h", name, .005, height)
            x, y = self.num(o, "x", name, -length / 2, length / 2), self.num(o, "y", name, 0, height)
            holes.append((max(-length / 2, x - w / 2), min(length / 2, x + w / 2), y, min(height, y + h)))
        look = {"material": d.get("material"), "tint": d.get("tint")}
        pieces, cuts = [], sorted({-length / 2, length / 2, *(v for h in holes for v in h[:2])})
        for a, b in zip(cuts, cuts[1:]):
            y = 0.0
            for low, high in [*sorted((h[2], h[3]) for h in holes if h[0] < (a + b) / 2 < h[1]), (height, height)]:
                if low - y > 1e-4 and b - a > 1e-4:
                    pieces.append((where, {"shape": "box", **look, "at": [(a + b) / 2, (y + low) / 2, 0], "half": [(b - a) / 2, (low - y) / 2, thick / 2]}))
                y = max(y, high)
        self.inside(at, turn, 1, pieces)
        saved, self.frame = self.frame, (*self.point(at), self.frame[3] + turn, self.frame[4])
        c, s, k = math.cos(self.frame[3]), math.sin(self.frame[3]), self.frame[4]
        for a, b, low, high in holes:
            if (b - a) * (high - low) * k * k > .03:  # a pinhole lets the sun in, but is too small to light the room with sky
                w = (b - a) / 2 * k
                self.portals.append(["window", *self.point([(a + b) / 2, (low + high) / 2, thick / 2 + .01]), w * c, 0, -w * s, 0, (high - low) / 2 * k, 0, s, 0, c])
        self.frame = saved


def _individual(part: Any, i: int) -> Any:
    """The same thing as another individual: everything that grows or is broken gets its own seed."""
    if isinstance(part, list):
        return [_individual(p, i) for p in part]
    if not isinstance(part, dict):
        return part
    other = {k: _individual(v, i) for k, v in part.items()}
    if part.get("shape") in ("plant", "rock", "piece") and isinstance(part.get("seed", 1), (int, float)):
        other["seed"] = (part.get("seed", 1) + i * 37) % 9999
    return other


def _steps(part: Any) -> list[Any]:
    """One part as the steps in which it appears. Anything malformed passes through whole, so its mistake is reported."""
    if not isinstance(part, dict):
        return [part]
    if part.get("shape") == "repeat" and isinstance(part.get("count"), int) and 1 <= part["count"] <= 200:
        step, turn, at = part.get("step") or [0, 0, 0], part.get("turn_step") or 0, part.get("at") or [0, 0, 0]
        try:
            return [{**part, "count": 1, "at": [a + i * s for a, s in zip(at, step)], "start_turn": i * turn} for i in range(part["count"])]
        except TypeError:
            return [part]
    points = part.get("points")
    if part.get("shape") == "line" and isinstance(points, list) and len(points) >= 2:
        try:
            lengths = [math.dist(a, b) for a, b in zip(points, points[1:])]
            pieces = []
            for a, b, length in zip(points, points[1:], lengths):
                n = max(1, round(40 * length / max(1e-6, sum(lengths))))
                mixed = [[x + (y - x) * i / n for x, y in zip(a, b)] for i in range(n + 1)]
                pieces += [{**part, "points": [p, q]} for p, q in zip(mixed, mixed[1:])]
            return pieces
        except TypeError:
            return [part]
    return [part]


def compile_story_world(scene: Any, *, approved_text: str | None = None) -> dict[str, Any]:
    """Returns {"text", "book"}; raises MotionSpecError with every problem when the author must repair it."""
    c = _Compiler(approved_text)
    if not isinstance(scene, dict):
        raise MotionSpecError(["story_world is not an object"])
    unknown = set(scene) - {"sky", "air", "inside", "sea", "ground", "dunes", "tracks", "materials", "scatter", "parts", "lights", "moving", "reveal", "camera", "grade"}
    if unknown:
        c.bad("story_world", f"unknown keys {', '.join(sorted(unknown))}")
    head: list[list[Any]] = []
    revealed = 0
    own = c.obj(scene.get("materials"), "materials") if scene.get("materials") is not None else {}
    if len(own) > MAX_RECIPES:
        c.bad("materials", f"more than {MAX_RECIPES}")
    for i, (name, recipe) in enumerate(list(own.items())[:MAX_RECIPES]):
        c.recipes[str(name)] = FIRST_RECIPE + i
        head.append(c.recipe(str(name), recipe))
    sky = c.obj(scene.get("sky"), "sky")
    rgb = lambda d, k, w, high=60.0, default=None: c.vec(d.get(k), f"{w}.{k}", low=0, high=high, default=default)  # noqa: E731
    toward = c.vec(sky.get("light_from"), "sky.light_from")
    if math.hypot(*toward) < 1e-3:
        c.bad("sky.light_from", "is zero")
    cover = c.num(sky, "cloud_cover", "sky", 0, 1)
    head.append(["sky", *toward, *rgb(sky, "top", "sky", 10), *rgb(sky, "horizon", "sky", 10), *rgb(sky, "glow", "sky", 10),
                 *rgb(sky, "cloud_lit", "sky", 10), *rgb(sky, "cloud_shade", "sky", 10), cover, 0])
    head.append(["sun", *rgb(sky, "light", "sky", 120)])
    stars = c.num(sky, "stars", "sky", 0, 1, 0)
    if stars:
        head.append(["stars", stars, .75, -.30, .62])
    air = c.obj(scene.get("air"), "air")
    head.append(["air", c.num(air, "fog", "air", 0, .12, 0), c.num(air, "fog_height", "air", .5, 200, 12), c.num(air, "mist", "air", 0, .05, 0),
                 c.num(air, "beams", "air", 0, .15, 0), c.num(air, "beam_range", "air", 1, 200, 40), .45])
    if air.get("color") is not None:
        head.append(["medium", *rgb(air, "color", "air", 3)])
    for i, f in enumerate(c.items(air.get("floating"), "air.floating", 0, 3)):
        name, f = f"air.floating[{i}]", c.obj(f, f"air.floating[{i}]")
        if str(f.get("kind")) not in FLOATING:
            c.bad(f"{name}.kind", f"is not one of {', '.join(FLOATING)}")
        head.append(["floating", FLOATING.get(str(f.get("kind")), 0), c.num(f, "amount", name, 0, 1), *c.vec(f.get("wind"), f"{name}.wind", low=-15, high=15, default=[0, 0, 0])])
    grade = c.obj(scene.get("grade"), "grade")
    head.append(["grade", c.num(grade, "exposure", "grade", .05, 8), c.num(grade, "saturation", "grade", 0, 1.6, 1), c.num(grade, "contrast", "grade", 1, 1.5, 1.2),
                 c.num(grade, "bloom", "grade", 0, .2, .08), c.num(grade, "vignette", "grade", 0, 1, .5), *rgb(grade, "gain", "grade", 2, [1, 1, 1]), *rgb(grade, "lift", "grade", .2, [0, 0, 0])])
    if scene.get("inside") is not None:
        room = c.obj(scene["inside"], "inside")
        head.append(["inside", *rgb(room, "window_light", "inside", 30), *rgb(room, "fill", "inside", 3), 2, 2, 2])
        if scene.get("sea") or scene.get("dunes") or scene.get("ground"):
            c.bad("inside", "a closed room cannot also have sea or ground")
    if scene.get("sea") is not None:
        sea = c.obj(scene["sea"], "sea")
        head.append(["sea", c.num(sea, "wind", "sea", 2, 20), *c.vec(sea.get("toward"), "sea.toward", 2, default=[1, .25]), c.num(sea, "height", "sea", .02, 1)])
    if scene.get("dunes") is not None or scene.get("ground") is not None:
        where = "ground" if scene.get("ground") is not None else "dunes"
        d = c.obj(scene[where], where)
        land = str(d.get("land", "dunes"))
        if land not in LANDS:
            c.bad(f"{where}.land", f"is not one of {', '.join(LANDS)}")
        size = c.num(d, "size", where, 5, 400, 60)
        look = c.paint({"material": d.get("material", "sand"), "tint": d.get("tint")}, where)
        head.append(["dunes", c.num(d, "height", where, 0, 200, 0 if land == "plain" else None), size, c.num(d, "flat_radius", where, 0, 150, 10),
                     *c.vec(d.get("flat_at"), f"{where}.flat_at", default=[0, 0, 0]), c.num(d, "seed", where, 0, 999, 1), 170 if land == "dunes" else max(220.0, min(700.0, size * 3.5)),
                     LANDS.get(land, 0), *c.vec(d.get("slope"), f"{where}.slope", 2, -1, 1, [0, 0]), *look])
    tracks = c.items(scene.get("tracks"), "tracks", 0, 24)
    if tracks:
        points = [c.vec(p, "tracks", 2) for p in tracks]
        if len(points) < 2 or any(math.dist(a, b) < .01 for a, b in zip(points, points[1:])):
            c.bad("tracks", "needs at least two different points")
        else:
            head.append(["track", len(points), *(v for p in points for v in p)])

    for i, part in enumerate(c.items(scene.get("parts"), "parts", 0 if scene.get("scatter") or scene.get("ground") else 1, 300)):
        c.part(part, f"parts[{i}]")
    copies = sum(c.scatter(field, f"scatter[{i}]") for i, field in enumerate(c.items(scene.get("scatter"), "scatter", 0, 8)))
    if copies > MAX_SCATTERED:
        c.bad("scatter", f"{copies} copies in all; at most {MAX_SCATTERED}")
    for i, light in enumerate(c.items(scene.get("lights"), "lights", 0, MAX_LIGHTS)):
        name, light = f"lights[{i}]", c.obj(light, f"lights[{i}]")
        c.words.append(["light", *c.vec(light.get("at"), f"{name}.at"), *rgb(light, "color", name, 2000), c.num(light, "size", name, .002, 5, .03), c.num(light, "flicker", name, 0, 1, 0), 1 if light.get("on_ground") is True else 0])
    for i, move in enumerate(c.items(scene.get("moving"), "moving", 0, MAX_MOVING)):
        name, move = f"moving[{i}]", c.obj(move, f"moving[{i}]")
        motion = {"spin": 1, "sway": 2, "flutter": 3}.get(str(move.get("motion")))
        if not motion:
            c.bad(f"{name}.motion", "is not spin, sway or flutter")
        axis = c.vec(move.get("axis"), f"{name}.axis")
        if math.hypot(*axis) < 1e-3:
            c.bad(f"{name}.axis", "is zero")
        c.words.append(["group", *c.vec(move.get("pivot"), f"{name}.pivot"), *axis, motion or 1, c.num(move, "speed", name, -20, 20), c.num(move, "amount", name, 0, 3.2, 0)])
        for j, part in enumerate(c.items(move.get("parts"), f"{name}.parts", 1, 100)):
            c.part(part, f"{name}.parts[{j}]")

    for i, shown in enumerate(c.items(scene.get("reveal"), "reveal", 0, 4)):
        name, shown = f"reveal[{i}]", c.obj(shown, f"reveal[{i}]")
        start, end = c.num(shown, "from", name, 0, 1), c.num(shown, "to", name, 0, 1)
        if end <= start:
            c.bad(f"{name}.to", "must be later than from")
        steps = [(f"{name}.parts[{j}]", step) for j, p in enumerate(c.items(shown.get("parts"), f"{name}.parts", 1, 60)) for step in _steps(p)]
        revealed += len(steps)
        if revealed > MAX_REVEALED:
            c.bad(name, f"more than {MAX_REVEALED} separate steps")
            break
        for j, (where, step) in enumerate(steps):
            drawn = isinstance(step, dict) and step.get("shape") == "line"
            c.words.append(["group", 0, 0, 0, 0, 1, 0, 4, start + (end - start) * j / max(1, len(steps) - 1), 0 if drawn else .12])
            c.part(step, where)

    camera = c.obj(scene.get("camera"), "camera")
    c.words.append(["shake", c.num(camera, "handheld", "camera", 0, 2, .3), 0])
    keys, last = c.items(camera.get("keys"), "camera.keys", 2, MAX_KEYS), -1.0
    for i, key in enumerate(keys):
        name, key = f"camera.keys[{i}]", c.obj(key, f"camera.keys[{i}]")
        at, eye, look = c.num(key, "at", name, 0, 1), c.vec(key.get("from"), f"{name}.from"), c.vec(key.get("look"), f"{name}.look")
        if at <= last or (i == 0 and at != 0) or (i == len(keys) - 1 and at != 1):
            c.bad(f"{name}.at", "keys must rise from 0 to 1")
        last = at
        gap = math.dist(eye, look)
        if gap < .02:
            c.bad(name, "the camera looks at its own position")
        if eye[1] < (.3 if scene.get("sea") and not scene.get("ground") else .02):
            c.bad(f"{name}.from", "the camera is under the surface")
        c.words.append(["key", at, *eye, *look, c.num(key, "lens", name, 10, 90), c.num(key, "focus", name, .05, 400, max(.05, min(400, gap))), c.num(key, "blur", name, 0, .2, .005)])
    words = [["tint", *t] for t in c.tints] + head + ([] if scene.get("inside") is None else c.portals) + c.words
    if sum(len(w) for w in words) > MAX_NUMBERS:
        c.bad("parts", "the place is too heavy; use fewer shapes")
    if c.problems:
        raise MotionSpecError(c.problems)
    return {"text": "\n".join(" ".join(w if isinstance(w, str) else format(w, ".6g") for w in line) for line in words) + "\n", "book": c.book, "shapes": c.parts}
