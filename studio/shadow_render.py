"""Local non-publishing Motion Board proof. Only accepts a reviewed rehearsal."""
import hashlib
import json
import re
import subprocess
import sys
import tempfile
import urllib.request
import wave
from pathlib import Path

from engine_c_motion_board import render_motion_board_mp4, SUPPORTED_MOTION_MODES
from religious_content_guard import fetch_verified_quran_verse, assert_quran_audio_policy, audit_religious_content
from render_episode import youtube_payload, capture_media_receipt, check_short_duration_bounds


def private_payload(ep):
    if ep.get("channel_id") != "tamanina_space" or not ep.get("title_ar", "").strip():
        raise ValueError("WRONG_CHANNEL_OR_TITLE")
    payload = youtube_payload(ep, {"privacyStatus": "private", "selfDeclaredMadeForKids": False})
    snippet = payload["snippet"]
    if (snippet["title"] != ep["title_ar"] or not snippet["description"].strip()
            or len(snippet["description"].encode()) > 5000 or snippet["categoryId"] != "22"
            or len(",".join(snippet["tags"])) + 2 * sum(" " in t for t in snippet["tags"]) > 500
            or any(c in snippet["title"] + snippet["description"] for c in "<>")):
        raise ValueError("INVALID_UPLOAD_METADATA")
    return payload


def checked_audio(scene, script, folder, index):
    src = folder / f"{index}.aiff"
    text = scene.get("voiceover", "").strip()
    citation = ""
    if scene.get("is_quran_recitation") is True:
        ref = scene["surah_ayah_ref"]
        if text or ref != script["surah_ayah_ref"] or scene["reciter_edition"] != script["reciter_edition"]:
            raise ValueError("RECITATION_CONFLICT")
        edition = script["reciter_edition"]
        if edition not in ("ar.husary", "ar.alafasy", "ar.minshawi"):
            raise ValueError("RECITER_NOT_APPROVED")
        assert_quran_audio_policy("quran_recitation", edition)
        verse = fetch_verified_quran_verse(*map(int, ref.split(":")), reciter=edition)
        url = verse.verified_reciter_audio_url
        if not url.startswith("https://cdn.islamic.network/quran/audio/") or f"/{edition}/" not in url:
            raise ValueError("SOURCE_UNVERIFIED")
        with urllib.request.urlopen(url, timeout=15) as response:
            if response.url != url:
                raise ValueError("REDIRECT")
            src.write_bytes(response.read(12_000_000))
        text, citation = verse.exact_uthmani_text_ar, verse.reference_citation
        if len(text) > 360:
            raise ValueError("UTHMANI_TRUNCATION")
    else:
        if not text or scene.get("surah_ayah_ref") or scene.get("character_id") == "quran_reciter" or "﴿" in text:
            raise ValueError("UNVERIFIED_NARRATION")
        subprocess.run(["say", "-v", "Majed", "-o", str(src), "--", text], check=True)
    audio = folder / f"{index}.wav"
    subprocess.run(["ffmpeg", "-v", "error", "-i", str(src), "-ar", "24000", "-ac", "1", str(audio)], check=True)
    with wave.open(str(audio)) as inp:
        duration = inp.getnframes() / inp.getframerate()
        raw = inp.readframes(inp.getnframes())
    return text, citation, duration, raw


def render(data, out):
    if (data.get("shadow_test") is not True or not data.get("ok") or data["review"]["decision"] != "APPROVE"
            or data["review"]["revision_items"] or not data["approval"]["trace_id"] or not data["ypp"]["can_auto_publish"]):
        raise ValueError("APPROVAL_REQUIRED")
    ep = dict(data["ep"], channel_id="tamanina_space")
    script = ep["script"]
    payload = private_payload(ep)
    scenes = script["scenes"]
    audit = audit_religious_content(script_text_ar=" ".join(s.get("voiceover", "") for s in scenes),
                                     has_quran_segment=any(s.get("is_quran_recitation") for s in scenes),
                                     quran_audio_engine=script.get("reciter_edition"), quran_reference=script.get("surah_ayah_ref"))
    if not audit["can_autonomous_publish"]:
        raise ValueError(audit["verdict"])
    out.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory() as temp:
        folder = Path(temp)
        mix = folder / "audio.wav"
        boards = []
        with wave.open(str(mix), "wb") as merged:
            merged.setparams((1, 2, 24000, 0, "NONE", "NONE"))
            for i, scene in enumerate(scenes):
                text, citation, dur, raw = checked_audio(scene, script, folder, i)
                merged.writeframes(raw)
                mode = scene.get("motion_mode")
                boards.append(dict(mode=mode if mode in SUPPORTED_MOTION_MODES else "arabic_kinetic_typography",
                                   duration_sec=dur, headline_ar=scene.get("on_screen_title_ar"),
                                   body_ar=text if citation else scene.get("on_screen_subtitle_ar") or text,
                                   citation_ar=citation))
        if check_short_duration_bounds(sum(b["duration_sec"] for b in boards), True):
            raise ValueError("INVALID_SHORT_DURATION")
        path = out / "shadow.mp4"
        # Master from the uncompressed scene mix, never an AAC transcode.
        master = out / "master.wav"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(mix), "-af",
                        "loudnorm=I=-16:TP=-1.7:LRA=11", "-ar", "48000", "-c:a", "pcm_s24le",
                        str(master)], check=True, timeout=120)
        result = render_motion_board_mp4(dict(scenes=boards, fps=30, title_ar=ep["title_ar"]), path, master, out / "frames.png")
        frame, cues = 0, []
        for index, board in enumerate(boards):
            end = frame + max(6, round(board["duration_sec"] * result["fps"]))
            cues.append(dict(scene=index + 1, start_frame=frame, end_frame_exclusive=end,
                             title_ar=board["headline_ar"], fps=result["fps"]))
            frame = end
        if frame != result["frames_rendered"]:
            raise ValueError("CUE_SHEET_MISMATCH")
        (out / "cues.json").write_text(json.dumps(cues, ensure_ascii=False, indent=2))
    verify = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(path), "-map", "0:v:0", "-map", "0:a:0",
                             "-af", "volumedetect", "-f", "null", "-"], capture_output=True, text=True, check=True)
    volume = re.search(r"mean_volume: (-?[\d.]+) dB", verify.stderr)
    if not volume or float(volume[1]) < -60 or "Video: h264" not in verify.stderr or "Audio: aac" not in verify.stderr:
        raise ValueError("MEDIA_UNVERIFIED")
    media = capture_media_receipt(path, out / "shadow.wav")
    receipt = dict(shadow_test=True, trace=data["trace"], media_receipt=media, bytes=path.stat().st_size, sha256=hashlib.sha256(path.read_bytes()).hexdigest(),
                   audio_db=float(volume[1]), duration=sum(b["duration_sec"] for b in boards), width=result["width"], height=result["height"],
                   metadata_valid=True, assets_complete=all(s.get("visual_source") == "motion_board" for s in scenes))
    (out / "payload.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2))
    (out / "media.json").write_text(json.dumps(receipt, indent=2))
    print(json.dumps(receipt))


if __name__ == "__main__":
    render(json.loads(Path(sys.argv[1]).read_text()), Path(sys.argv[2]))
