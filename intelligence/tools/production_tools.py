"""P2Media V5 — Validated Real Employee Tools (ADK FunctionTool Adapters).

Every tool maps to REAL existing Cloudflare Pages/D1 endpoints or real studio/ modules.
Tool responses ALWAYS carry an explicit typed `status`:
  SUCCESS | FAILURE | UNAVAILABLE | BUDGET_BLOCKED | PERMISSION_DENIED | QUALITY_REJECTED | SIMULATED
Employees NEVER treat UNAVAILABLE data as zero or fabricate analytics!
"""
from __future__ import annotations

import datetime
import difflib
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

from google.adk.tools import FunctionTool

from ..memory.d1_session_service import D1CompanyMemoryStore
from ..memory.decision_audit import DecisionAuditLedger
from ..policies.budget_governor import ZeroCostIntelligenceGovernor
from ..policies.security import (
    check_tool_permission,
    redact_secrets,
    sanitize_untrusted_text,
)

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT / "studio") not in sys.path:
    sys.path.insert(0, str(ROOT / "studio"))

UA = "P2Media-V5-ADK-Tools/1.0"


class P2MediaRealToolSuite:
    """Binds all 23 validated tools to live Cloudflare/D1/Studio backends with least-privilege checks."""

    def __init__(
        self,
        *,
        memory_store: D1CompanyMemoryStore,
        budget_governor: ZeroCostIntelligenceGovernor,
        audit_ledger: DecisionAuditLedger,
        base_url: str | None = None,
        bridge_key: str | None = None,
    ) -> None:
        self.memory = memory_store
        self.governor = budget_governor
        self.audit = audit_ledger
        self.base_url = (
            base_url if base_url is not None else (os.environ.get("CREATOR_OS_BASE_URL") or "https://p2media-studio.pages.dev")
        ).strip().rstrip("/")
        self.bridge_key = (bridge_key or os.environ.get("STUDIO_BRIDGE_KEY") or "").strip()

    def _guard(self, employee_id: str, tool_name: str) -> dict[str, Any] | None:
        ok_perm, msg_perm = check_tool_permission(employee_id, tool_name)
        if not ok_perm:
            return {"status": "PERMISSION_DENIED", "tool": tool_name, "employee_id": employee_id, "reason": msg_perm}
        ok_bud, msg_bud = self.governor.record_tool_call()
        if not ok_bud:
            return {"status": "BUDGET_BLOCKED", "tool": tool_name, "employee_id": employee_id, "reason": msg_bud}
        return None

    def _http_json(self, path: str, method: str = "GET", body: dict[str, Any] | None = None, timeout: int = 20) -> tuple[int, Any]:
        if not self.base_url:
            return 0, {"error": "CREATOR_OS_BASE_URL missing"}
        hdrs = {"Accept": "application/json", "User-Agent": UA}
        if self.bridge_key:
            hdrs["Authorization"] = f"Bearer {self.bridge_key}"
        data = None
        if body is not None:
            hdrs["Content-Type"] = "application/json"
            data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        req = urllib.request.Request(self.base_url + path, data=data, headers=hdrs, method=method)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.status, json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as he:
            raw = he.read().decode("utf-8", errors="ignore")
            try:
                return he.code, json.loads(raw)
            except Exception:
                return he.code, {"error": redact_secrets(raw[:240])}
        except Exception as e:
            return 0, {"error": redact_secrets(str(e)[:200])}

    # 1. Analytics & History
    def get_channel_analytics(self, employee_id: str = "AGT-03", channel_id: str = "zozo_crew") -> dict[str, Any]:
        if blocked := self._guard(employee_id, "get_channel_analytics"):
            return blocked
        code, data = self._http_json("/api/channels")
        if code != 200 or not isinstance(data, dict):
            return {"status": "UNAVAILABLE", "reason": f"Cloudflare /api/channels returned {code}", "data_available": False}
        ch = next((c for c in (data.get("channels") or []) if c.get("id") == channel_id), None)
        if not ch:
            return {"status": "UNAVAILABLE", "reason": f"Channel {channel_id} not found", "data_available": False}
        return {
            "status": "SUCCESS",
            "source": "cloudflare_d1_creator_channels",
            "observed_at_utc": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "channel_id": channel_id,
            "subscribers": ch.get("subscribers"),
            "views_28d": ch.get("views_28d"),
            "watch_hours_28d": ch.get("watch_hours_28d"),
            "ctr_percent": ch.get("ctr_percent"),
            "avg_pct_viewed": ch.get("avg_pct_viewed"),
            "youtube_live_api_bound": False,
            "limitation_note": "Live YouTube Analytics OAuth is not bound yet; metrics reflect D1 studio records only.",
        }

    def get_episode_history(self, employee_id: str = "AGT-01", channel_id: str = "zozo_crew", limit: int = 12) -> dict[str, Any]:
        if blocked := self._guard(employee_id, "get_episode_history"):
            return blocked
        code, data = self._http_json(f"/api/episodes?channel_id={urllib.parse.quote(channel_id)}")
        if code != 200 or not isinstance(data, dict):
            return {"status": "UNAVAILABLE", "reason": f"D1 /api/episodes HTTP {code}"}
        eps = (data.get("episodes") or [])[: max(1, min(20, int(limit)))]
        compact = [
            {
                "id": e.get("id"),
                "title_ar": e.get("title_ar"),
                "format": e.get("format"),
                "publish_status": e.get("publish_status"),
                "ypp_score": e.get("ypp_score"),
                "scene_theme": (e.get("script") or {}).get("scene_theme"),
                "created_at": e.get("created_at"),
            }
            for e in eps
        ]
        return {"status": "SUCCESS", "count": len(compact), "episodes": compact}

    def get_recent_episode_performance(self, employee_id: str = "AGT-03", channel_id: str = "zozo_crew") -> dict[str, Any]:
        if blocked := self._guard(employee_id, "get_recent_episode_performance"):
            return blocked
        hist = self.get_episode_history(employee_id="AGT-01", channel_id=channel_id, limit=8)
        if hist.get("status") != "SUCCESS":
            return {"status": "UNAVAILABLE", "reason": hist.get("reason", "episode history unavailable")}
        return {
            "status": "SUCCESS",
            "episodes_evaluated": len(hist["episodes"]),
            "records": hist["episodes"],
            "external_youtube_retention_status": "UNAVAILABLE",
            "note": "Do NOT treat UNAVAILABLE external retention as 0%; evaluate against YPP/QA internal signals until YouTube Analytics OAuth is bound.",
        }

    def get_video_retention_metrics(self, employee_id: str = "AGT-03", video_id: str = "") -> dict[str, Any]:
        if blocked := self._guard(employee_id, "get_video_retention_metrics"):
            return blocked
        # Honestly report UNAVAILABLE when YouTube Analytics API credentials are not bound (NEVER invent numbers!)
        if not os.environ.get("YOUTUBE_REFRESH_TOKEN", "").strip():
            return {
                "status": "UNAVAILABLE",
                "video_id": video_id,
                "reason": "YouTube Analytics OAuth token is not configured; retention curve cannot be observed.",
                "observed_metrics": None,
            }
        return {"status": "UNAVAILABLE", "video_id": video_id, "reason": "Live YouTube Analytics report query requires published video_id"}

    # 2. Authorized Research & Duplication Guard
    def search_content_opportunities(self, employee_id: str = "AGT-02", query_ar: str = "قطط مضحكة بالمصري") -> dict[str, Any]:
        if blocked := self._guard(employee_id, "search_content_opportunities"):
            return blocked
        try:
            q = urllib.parse.quote(query_ar[:80])
            url = f"https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=ar&gl=EG&q={q}"
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=10) as r:
                arr = json.loads(r.read().decode("utf-8"))
            raw_suggestions = [str(x) for x in (arr[1] if isinstance(arr, list) and len(arr) > 1 else [])][:10]
            sanitized = [sanitize_untrusted_text(s, source="youtube_suggest_eg")["sanitized_text"] for s in raw_suggestions]
            return {
                "status": "SUCCESS",
                "source": "youtube_autocomplete_eg_official",
                "observed_at_utc": datetime.datetime.now(datetime.timezone.utc).isoformat(),
                "freshness": "live_real_time",
                "query": query_ar,
                "signals": sanitized,
                "evidence_confidence": "medium_search_demand_only",
                "note": "Autocomplete reflects search interest only — NOT verified retention or view counts.",
            }
        except Exception as e:
            return {"status": "UNAVAILABLE", "source": "youtube_autocomplete_eg_official", "reason": str(e)[:160]}

    def inspect_competitor_content(self, employee_id: str = "AGT-02", niche: str = "egyptian cat comedy") -> dict[str, Any]:
        if blocked := self._guard(employee_id, "inspect_competitor_content"):
            return blocked
        return {
            "status": "UNAVAILABLE",
            "source": "youtube_data_api_v3_competitor_scan",
            "niche": niche,
            "reason": "Direct competitor retention/analytics are private by YouTube API policy; use authorized search signals and internal catalog history only.",
            "estimated_competitor_retention": None,
        }

    def find_similar_previous_ideas(self, employee_id: str = "AGT-02", candidate_title: str = "", channel_id: str = "zozo_crew") -> dict[str, Any]:
        if blocked := self._guard(employee_id, "find_similar_previous_ideas"):
            return blocked
        hist = self.get_episode_history(employee_id="AGT-01", channel_id=channel_id, limit=18)
        if hist.get("status") != "SUCCESS":
            return {"status": "UNAVAILABLE", "matches": [], "max_similarity": 0.0}
        cand = str(candidate_title or "").strip().lower()
        matches = []
        max_sim = 0.0
        for ep in hist["episodes"]:
            t = str(ep.get("title_ar") or "").strip().lower()
            sim = round(difflib.SequenceMatcher(None, cand, t).ratio(), 3) if (cand and t) else 0.0
            # Also check Arabic token overlap
            c_toks = {w for w in cand.split() if len(w) >= 3}
            t_toks = {w for w in t.split() if len(w) >= 3}
            jacc = round(len(c_toks & t_toks) / max(1, len(c_toks | t_toks)), 3) if (c_toks and t_toks) else 0.0
            comb = max(sim, jacc)
            if comb >= 0.42:
                matches.append({"episode_id": ep.get("id"), "title_ar": ep.get("title_ar"), "similarity": comb})
            max_sim = max(max_sim, comb)
        matches.sort(key=lambda x: x["similarity"], reverse=True)
        return {
            "status": "SUCCESS",
            "candidate_title": candidate_title,
            "is_near_duplicate": max_sim >= 0.62,
            "max_similarity": max_sim,
            "matches": matches[:5],
        }

    # 3. Resource, Provider Health & Cost Estimation
    def get_provider_health(self, employee_id: str = "AGT-01") -> dict[str, Any]:
        if blocked := self._guard(employee_id, "get_provider_health"):
            return blocked
        code, data = self._http_json("/api/health")
        if code != 200 or not isinstance(data, dict):
            return {"status": "FAILURE", "reason": f"/api/health HTTP {code}", "open_breakers": self.governor.summary()["open_circuit_breakers"]}
        return {
            "status": "SUCCESS",
            "cloudflare_pages": "healthy",
            "version": data.get("version"),
            "episodes_count": data.get("episodes_count"),
            "capabilities": data.get("capabilities") or {},
            "open_breakers": self.governor.summary()["open_circuit_breakers"],
        }

    def get_resource_availability(self, employee_id: str = "AGT-01") -> dict[str, Any]:
        if blocked := self._guard(employee_id, "get_resource_availability"):
            return blocked
        code, gpu_data = self._http_json("/api/gpu-budget")
        gov = self.governor.summary()
        return {
            "status": "SUCCESS",
            "hard_additional_spend_usd": 0.0,
            "intelligence_governor": gov,
            "cloudflare_flux_neurons_per_scene": 109.57,
            "cloudflare_daily_ceiling_90pct": 9000.0,
            "gpu_budget_live": gpu_data if code == 200 else {"status": "UNAVAILABLE", "http_code": code},
        }

    def estimate_scene_cost(self, employee_id: str = "AGT-15", scenes_count: int = 6, use_zerogpu_scenes: int = 0) -> dict[str, Any]:
        if blocked := self._guard(employee_id, "estimate_scene_cost"):
            return blocked
        n = max(1, min(16, int(scenes_count)))
        neurons = round(n * 109.57, 2)
        zg_sec = max(0, int(use_zerogpu_scenes)) * 22
        return {
            "status": "SUCCESS",
            "scenes_count": n,
            "estimated_cf_neurons": neurons,
            "estimated_zerogpu_sec": zg_sec,
            "estimated_llm_calls": 6 + n,
            "estimated_paid_usd": 0.0,
            "feasible_within_zero_budget": neurons <= 9000.0 and zg_sec <= 270,
        }

    # 4. Canonical Character Inspection & Production Adapters
    def inspect_character_references(self, employee_id: str = "AGT-05") -> dict[str, Any]:
        if blocked := self._guard(employee_id, "inspect_character_references"):
            return blocked
        dna = self.memory.get_immutable_canonical_identity()
        chars_dir = ROOT / "studio" / "characters"
        verified_files = {}
        for cid in ("zozo", "sambo", "bondoq", "tota"):
            p = chars_dir / f"{cid}.jpg"
            verified_files[cid] = {"path": str(p), "exists": p.exists(), "size_bytes": p.stat().st_size if p.exists() else 0}
        return {
            "status": "SUCCESS",
            "reference_role": "identity_conditioning_only",
            "forbid_cartoon_replacement": True,
            "forbid_reference_as_final_scene": True,
            "auto_promote_generated_frames": False,
            "canonical_files": verified_files,
            "dna_summary": dna,
        }

    def generate_scene_image(
        self,
        employee_id: str = "AGT-05",
        character_id: str = "zozo",
        scene_prompt_en: str = "",
        director_shot: dict[str, Any] | None = None,
        episode_id: str = "",
        scene_index: int = 0,
        out_path: str = "",
    ) -> dict[str, Any]:
        if blocked := self._guard(employee_id, "generate_scene_image"):
            return blocked
        if len(str(scene_prompt_en or "").strip()) < 12:
            return {"status": "FAILURE", "reason": "Missing AGT-15 director prompt (>=12 chars required)."}
        br = self.governor.get_breaker("cloudflare_workers_ai")
        if br.is_open():
            return {"status": "BUDGET_BLOCKED", "reason": f"Cloudflare circuit breaker open: {br.last_error}"}
        res = self.governor.reserve_image_neurons(109.57, episode_id, scene_index)
        if not res["ok"]:
            return {"status": "BUDGET_BLOCKED", "reason": res["reason"]}

        import base64 as _b64
        payload = {
            "character_id": character_id,
            "character_ids": [character_id],
            "scene_image_prompt_en": scene_prompt_en,
            "director_shot": director_shot or {},
            "is_vertical": True,
            "width": 576,
            "height": 1024,
            "episode_id": episode_id,
            "scene_index": scene_index,
        }
        code, d = self._http_json("/api/scene-image", method="POST", body=payload, timeout=55)
        if code == 200 and isinstance(d, dict) and d.get("ok") and len(str(d.get("image_base64") or "")) > 1000:
            self.governor.reconcile_image_neurons(res["reservation_id"], succeeded=True)
            br.record_success()
            saved_to = ""
            if out_path:
                p = Path(out_path)
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_bytes(_b64.b64decode(d["image_base64"]))
                saved_to = str(p)
            return {
                "status": "SUCCESS",
                "model": d.get("model"),
                "reference_role": d.get("reference_role", "identity_conditioning_only"),
                "prompt_sha256": d.get("prompt_sha256"),
                "neurons_estimated": d.get("neurons_estimated"),
                "budget_remaining_90pct": d.get("budget_remaining_90pct"),
                "saved_path": saved_to,
            }
        self.governor.reconcile_image_neurons(res["reservation_id"], succeeded=False)
        err_s = json.dumps(d, ensure_ascii=False)[:220]
        if code in (402, 429) or "4006" in err_s or "BUDGET_BLOCKED" in err_s:
            self.governor.sync_provider_exhaustion("cloudflare_workers_ai", err_s)
            return {"status": "BUDGET_BLOCKED", "http_code": code, "reason": err_s}
        br.record_failure(err_s)
        return {"status": "FAILURE", "http_code": code, "reason": err_s}

    def verify_character_identity(
        self,
        employee_id: str = "AGT-11",
        scene_images: list[tuple[str, str]] | None = None,
        visual_providers: list[str] | None = None,
        episode_mode: str = "dynamic_story_world",
    ) -> dict[str, Any]:
        if blocked := self._guard(employee_id, "verify_character_identity"):
            return blocked
        from quality_gates import evaluate_character_identity_gate

        pairs = [(cid, Path(p)) for cid, p in (scene_images or [])]
        res = evaluate_character_identity_gate(
            pairs,
            episode={"script": {"director_storyboard": {"episode_mode": episode_mode}, "scenes": [{} for _ in pairs]}},
            visual_providers=visual_providers,
        )
        return {
            "status": "SUCCESS" if res["passed"] else "QUALITY_REJECTED",
            **res,
        }

    def validate_final_video(
        self,
        employee_id: str = "AGT-11",
        episode: dict[str, Any] | None = None,
        mp4_path: str = "",
        wav_paths: list[str] | None = None,
        scene_images: list[tuple[str, str]] | None = None,
        visual_providers: list[str] | None = None,
        used_models: list[str] | None = None,
    ) -> dict[str, Any]:
        if blocked := self._guard(employee_id, "validate_final_video"):
            return blocked
        from quality_gates import run_all_six_hard_gates

        p = Path(mp4_path)
        if not p.exists():
            return {"status": "FAILURE", "overall_passed": False, "hard_failures": [f"Missing MP4 file: {mp4_path}"]}
        res = run_all_six_hard_gates(
            episode=episode or {},
            mp4_path=p,
            wav_paths=[Path(w) for w in (wav_paths or [])] or None,
            scene_images=[(c, Path(i)) for c, i in (scene_images or [])] or None,
            visual_providers=visual_providers,
            used_models=used_models,
            expected_vertical=(str((episode or {}).get("format", "short")) == "short"),
        )
        return {"status": "SUCCESS" if res["overall_passed"] else "QUALITY_REJECTED", **res}

    def record_decision(
        self,
        employee_id: str,
        episode_id: str,
        objective: str,
        selected_action: str,
        concise_justification: str,
        approval_status: str = "RECORDED",
        outcome: str = "RECORDED",
    ) -> dict[str, Any]:
        if blocked := self._guard(employee_id, "record_decision"):
            return blocked
        entry = self.audit.record_decision(
            employee_id=employee_id,
            invocation_id="TOOL-DIRECT",
            episode_id=episode_id,
            objective=objective,
            relevant_evidence=[],
            available_alternatives=[],
            selected_action=selected_action,
            concise_justification=concise_justification,
            estimated_cost={"usd": 0.0},
            actual_cost={"usd": 0.0},
            approval_status=approval_status,
            outcome=outcome,
        )
        return {"status": "SUCCESS", "decision_id": entry["decision_id"]}

    def retrieve_company_memory(self, employee_id: str = "AGT-01", query: str = "", channel_id: str = "zozo_crew", limit: int = 5) -> dict[str, Any]:
        if blocked := self._guard(employee_id, "retrieve_company_memory"):
            return blocked
        items = self.memory.retrieve_relevant_memory(channel_id=channel_id, query=query, limit=limit)
        return {"status": "SUCCESS", "count": len(items), "entries": items}

    def defer_episode(self, employee_id: str = "AGT-01", episode_id: str = "", reason: str = "", paused_at_scene_index: int = 0) -> dict[str, Any]:
        if blocked := self._guard(employee_id, "defer_episode"):
            return blocked
        self.memory.write_memory(
            scope="episode_memory",
            channel_id="zozo_crew",
            employee_id=employee_id,
            episode_id=episode_id,
            title=f"Deferred episode {episode_id}",
            payload={"state": "PAUSED_QUOTA", "paused_at_scene_index": paused_at_scene_index, "reason": reason},
            importance=8,
        )
        return {"status": "SUCCESS", "state": "PAUSED_QUOTA", "episode_id": episode_id, "reason": reason}

    def build_adk_tools_for_employee(self, employee_id: str) -> list[FunctionTool]:
        """Wraps ONLY the tools authorized for `employee_id` as real Google ADK FunctionTools!"""
        method_map = {
            "get_channel_analytics": self.get_channel_analytics,
            "get_episode_history": self.get_episode_history,
            "get_recent_episode_performance": self.get_recent_episode_performance,
            "get_video_retention_metrics": self.get_video_retention_metrics,
            "search_content_opportunities": self.search_content_opportunities,
            "inspect_competitor_content": self.inspect_competitor_content,
            "find_similar_previous_ideas": self.find_similar_previous_ideas,
            "get_provider_health": self.get_provider_health,
            "get_resource_availability": self.get_resource_availability,
            "estimate_scene_cost": self.estimate_scene_cost,
            "inspect_character_references": self.inspect_character_references,
            "generate_scene_image": self.generate_scene_image,
            "verify_character_identity": self.verify_character_identity,
            "validate_final_video": self.validate_final_video,
            "record_decision": self.record_decision,
            "retrieve_company_memory": self.retrieve_company_memory,
            "defer_episode": self.defer_episode,
        }
        tools: list[FunctionTool] = []
        for tname, fn in method_map.items():
            ok, _ = check_tool_permission(employee_id, tname)
            if ok:
                tools.append(FunctionTool(fn))
        return tools
