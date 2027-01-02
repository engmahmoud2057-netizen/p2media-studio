"""Isolated pilot: Yara writes two places, then each is filmed on its own machine. No claim, no episode, no upload, no message.

python studio/story_world/pilot.py write OUT      -> OUT/<id>/story_world.json, every draft and sheet, OUT/report.json
python studio/story_world/pilot.py film OUT <id>  -> OUT/<id>/<id>.mp4 and timing.json
"""
from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path
from typing import Any

sys.path[:0] = [str(Path(__file__).resolve().parents[2])]

from studio.engines.story_world_engine import build_renderer, render_story_world  # noqa: E402
from studio.story_world.author import author_story_worlds  # noqa: E402
from studio.story_world.scene import compile_story_world  # noqa: E402

STORIES: list[dict[str, Any]] = [
    {"id": "lighthouse", "seconds": 6, "voiceover": "على صخرةٍ عند مدخل الإسكندرية، كانت نارٌ لا تنام... تراها السفن قبل أن ترى المدينة."},
    {"id": "dark_room", "seconds": 6, "voiceover": "في غرفةٍ مظلمة بالقاهرة، دخل خيطُ ضوءٍ من ثقبٍ صغير... فغيّر ما نعرفه عن الرؤية."},
]
for story in STORIES:
    story["approved_text"] = story["voiceover"]


def write(out: Path) -> None:
    def keep(scene_id: str, name: str, value: Any) -> None:
        (out / scene_id).mkdir(parents=True, exist_ok=True)
        target = out / scene_id / name
        target.write_bytes(value) if isinstance(value, bytes) else target.write_text(json.dumps(value, ensure_ascii=False, indent=1), encoding="utf-8")

    started = time.perf_counter()
    out.mkdir(parents=True, exist_ok=True)
    build_renderer()
    result = author_story_worlds(STORIES, keep=keep)
    for scene_id, scene in result["scenes"].items():
        keep(scene_id, "story_world.json", scene)
    report = {"scenes": result["report"], "requests": result["requests"], "seconds": round(time.perf_counter() - started, 1)}
    (out / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=1))
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as handle:
            handle.write(f"ids={json.dumps(sorted(result['scenes']))}\n")


def film(out: Path, scene_id: str) -> int:
    story = next(s for s in STORIES if s["id"] == scene_id)
    scene = json.loads((out / scene_id / "story_world.json").read_text(encoding="utf-8"))
    compiled = compile_story_world(scene, approved_text=story["approved_text"])
    timing = render_story_world(compiled, out / scene_id / f"{scene_id}.mp4", seconds=story["seconds"])
    timing["cpus"] = os.cpu_count()
    (out / scene_id / "timing.json").write_text(json.dumps(timing, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(timing, ensure_ascii=False))
    return 0 if timing["ok"] else 1


if __name__ == "__main__":
    if len(sys.argv) >= 3 and sys.argv[1] == "write":
        write(Path(sys.argv[2]))
    elif len(sys.argv) >= 4 and sys.argv[1] == "film":
        sys.exit(film(Path(sys.argv[2]), sys.argv[3]))
    else:
        sys.exit(__doc__)
