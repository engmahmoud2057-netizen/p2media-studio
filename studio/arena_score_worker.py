"""Stateless scoring worker. Receives no arm, provider, source, feedback or memory."""
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

def blind_score(text, rubric, artifact_dir=None, blind_id=None):
    # No bridge key, Telegram credentials, assignment, receipts, feedback or prior files.
    with tempfile.TemporaryDirectory() as tmp:
        env = {k:os.environ[k] for k in ("PATH","HOME","PLAYWRIGHT_BROWSERS_PATH","LANG") if k in os.environ}
        proc = subprocess.run([sys.executable, "-E", str(Path(__file__).resolve()), "--score"],
                              cwd=tmp, input=json.dumps(dict(text=text,rubric=rubric)), capture_output=True, text=True, env=env,
                              check=True, timeout=180)
        result = json.loads(proc.stdout.splitlines()[-1])
        if artifact_dir is not None and result.get("artifact_sha256"):
            import shutil, re
            if not re.fullmatch("[0-9a-f]{64}",blind_id or ""):
                raise ValueError("INVALID_BLIND_DIGEST")
            artifact_dir.mkdir(parents=True,exist_ok=True)
            for image in Path(tmp).glob("BLIND-*"):
                if image.is_file() and image.suffix in {".png",".mp4"}:
                    name = "BLIND-" + blind_id[:12].upper() + image.name[18:]
                    shutil.copyfile(image, artifact_dir / name)
        return result


def assess():
    import secrets, hashlib
    import arena_independent_evaluator as evaluator
    root = Path.cwd()
    packet = json.load(sys.stdin)
    result = evaluator._score_blind_output(output_text=packet["text"], rubric=packet["rubric"],
                                                artifact_dir=root, blind_id=secrets.token_hex(16))
    if result.get("artifact_sha256"):
        if packet.get("rubric", {}).get("evaluation_mode") == "motion_board_mp4":
            artifacts = list(root.glob("*_motion.mp4"))
        else:
            artifacts = list(root.glob("*_frame.png"))
        if len(artifacts) != 1 or hashlib.sha256(artifacts[0].read_bytes()).hexdigest() != result["artifact_sha256"]:
            raise RuntimeError("ASSESSMENT_HASH_MISMATCH")
    print(json.dumps(result))



if __name__ == "__main__":
    assess()
