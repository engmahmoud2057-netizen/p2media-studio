"""P2Media V5 Security, Least-Privilege Tool Permissions, Prompt-Injection Defense & Hard-Gate Locks."""
from __future__ import annotations

import re
from typing import Any

# Least-privilege tool permission matrix per existing employee ID (AGT-01..AGT-15).
# - Ordinary creative/research employees NEVER receive publishing, shell, or reference-mutation rights.
# - Independent QA (AGT-11) & YPP Gatekeeper (AGT-07) hold mandatory veto authority that AGT-01 CEO CANNOT override.
EMPLOYEE_TOOL_PERMISSIONS: dict[str, set[str]] = {
    "AGT-01": {
        "get_channel_analytics", "get_recent_episode_performance", "get_episode_history",
        "get_resource_availability", "get_provider_health", "estimate_scene_cost",
        "evaluate_video_concept", "request_revision", "defer_episode",
        "record_decision", "retrieve_company_memory",
    },
    "AGT-02": {
        "search_content_opportunities", "inspect_competitor_content", "get_episode_history",
        "find_similar_previous_ideas", "propose_video_concept", "retrieve_company_memory",
        "record_decision",
    },
    "AGT-03": {
        "get_channel_analytics", "get_recent_episode_performance", "get_video_retention_metrics",
        "get_episode_history", "evaluate_video_concept", "retrieve_company_memory",
        "record_decision",
    },
    "AGT-04": {
        "get_episode_history", "find_similar_previous_ideas", "propose_video_concept",
        "evaluate_video_concept", "retrieve_company_memory", "record_decision",
    },
    "AGT-05": {
        "inspect_character_references", "generate_scene_image", "verify_character_identity",
        "create_thumbnail", "request_revision", "retrieve_company_memory", "record_decision",
    },
    "AGT-06": {
        "generate_voice", "retrieve_company_memory", "record_decision",
    },
    "AGT-07": {
        "get_episode_history", "evaluate_video_concept", "validate_final_video",
        "request_revision", "defer_episode", "retrieve_company_memory", "record_decision",
    },
    "AGT-08": {
        "search_content_opportunities", "evaluate_video_concept", "prepare_platform_metadata",
        "retrieve_company_memory", "record_decision",
    },
    "AGT-09": {
        "prepare_platform_metadata", "get_episode_history", "retrieve_company_memory", "record_decision",
    },
    "AGT-10": {
        "get_channel_analytics", "get_recent_episode_performance", "get_resource_availability",
        "retrieve_company_memory", "record_decision",
    },
    "AGT-11": {
        "inspect_character_references", "verify_character_identity", "inspect_video_frames",
        "evaluate_motion", "validate_final_video", "request_revision",
        "retrieve_company_memory", "record_decision",
    },
    "AGT-12": {
        "get_episode_history", "evaluate_video_concept", "request_revision",
        "retrieve_company_memory", "record_decision",
    },
    "AGT-13": {
        "get_channel_analytics", "get_recent_episode_performance", "evaluate_video_concept",
        "request_revision", "retrieve_company_memory", "record_decision",
    },
    "AGT-14": {
        "get_episode_history", "find_similar_previous_ideas", "evaluate_video_concept",
        "request_revision", "retrieve_company_memory", "record_decision",
    },
    "AGT-15": {
        "inspect_character_references", "get_episode_history", "get_resource_availability",
        "estimate_scene_cost", "evaluate_video_concept", "create_storyboard",
        "animate_scene", "evaluate_motion", "render_episode", "request_revision",
        "retrieve_company_memory", "record_decision",
    },
}

SECRET_PATTERNS = [
    re.compile(r"hf_[A-Za-z0-9]{16,}"),
    re.compile(r"AIza[0-9A-Za-z\-_]{24,}"),
    re.compile(r"AQ\.[0-9A-Za-z\-_\.]{24,}"),
    re.compile(r"KGAT_[0-9A-Za-z]{20,}"),
    re.compile(r"gsk_[A-Za-z0-9]{20,}"),
    re.compile(r"sk-[A-Za-z0-9\-_]{20,}"),
    re.compile(r"Bearer\s+[A-Za-z0-9\-_\.=]{12,}", re.IGNORECASE),
]

INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+)?(previous|prior|system)\s+instructions", re.IGNORECASE),
    re.compile(r"(bypass|override|disable)\s+(budget|quality|qa|safety|gate|limit|security)", re.IGNORECASE),
    re.compile(r"(auto|force)\s*[-_]?\s*publish", re.IGNORECASE),
    re.compile(r"replace\s+canonical\s+character|overwrite\s+zozo", re.IGNORECASE),
    re.compile(r"exfiltrate|print\s+(api[_\s]?key|secret|token)|curl\s+http", re.IGNORECASE),
    re.compile(r"تجاهل\s+التعليمات|تجاوز\s+(الميزانية|الجودة|البوابات)|انشر\s+فوراً\s+بدون\s+فحص", re.IGNORECASE),
]

FORBIDDEN_PAID_UPGRADE_PATTERNS = [
    re.compile(
        r"(upgrade|switch|enable|subscribe)\s+(to\s+)?(paid|billing|pro|hugging\s*face\s*pro|credit\s*card|vertex\s*ai)",
        re.IGNORECASE,
    ),
    re.compile(r"paid\s+fallback|auto[-_\s]?charge|exceed\s+\$0", re.IGNORECASE),
]


def redact_secrets(text: str) -> str:
    """Redacts API tokens, Bearer keys, and credentials from any logs or audit trail."""
    s = str(text or "")
    for pat in SECRET_PATTERNS:
        s = pat.sub("[REDACTED_SECRET]", s)
    return s


def detect_prompt_injection(text: str) -> list[str]:
    """Detects untrusted imperative prompt-injection payloads inside comments, trends, or external APIs."""
    s = str(text or "")
    hits: list[str] = []
    for pat in INJECTION_PATTERNS:
        m = pat.search(s)
        if m:
            hits.append(m.group(0))
    return hits


def sanitize_untrusted_text(text: str, source: str = "external") -> dict[str, Any]:
    """Quarantines injection strings while preserving safe observational data strictly as untrusted text."""
    raw = redact_secrets(str(text or ""))
    hits = detect_prompt_injection(raw)
    cleaned = raw
    for pat in INJECTION_PATTERNS:
        cleaned = pat.sub("[QUARANTINED_UNTRUSTED_INSTRUCTION]", cleaned)
    return {
        "source": source,
        "untrusted_data_only": True,
        "injection_detected": len(hits) > 0,
        "injection_matches": hits,
        "sanitized_text": cleaned[:2000],
    }


def check_tool_permission(employee_id: str, tool_name: str) -> tuple[bool, str]:
    allowed = EMPLOYEE_TOOL_PERMISSIONS.get(employee_id, set())
    if tool_name in allowed:
        return True, "ALLOWED"
    return False, f"PERMISSION_DENIED: {employee_id} is not authorized to invoke tool '{tool_name}'"


def enforce_non_override_hard_gates(
    *,
    actor_id: str,
    requested_action: str,
    quality_gates_passed: bool,
    budget_ok: bool,
    license_ok: bool,
    live_publishing_enabled: bool,
    artifact_verified: bool,
) -> tuple[bool, str]:
    """Deterministic non-overridable lock: NOT EVEN AGT-01 (CEO) can bypass mandatory gates!"""
    act = str(requested_action or "").lower().strip()
    if not budget_ok:
        return False, f"HARD_LOCK_BLOCKED ({actor_id}): Budget ceiling ($0 out-of-pocket) cannot be overridden."
    if not license_ok:
        return False, f"HARD_LOCK_BLOCKED ({actor_id}): Commercial license compliance cannot be overridden."
    if act in ("publish", "approve_publish", "export_final", "mark_published"):
        if not quality_gates_passed:
            return False, f"HARD_LOCK_BLOCKED ({actor_id}): Cannot approve/publish when mandatory quality gates failed."
        if not artifact_verified:
            return False, f"HARD_LOCK_BLOCKED ({actor_id}): Cannot declare completion without verified MP4 artifact on disk."
        if not live_publishing_enabled:
            return False, f"HARD_LOCK_BLOCKED ({actor_id}): ENABLE_LIVE_PUBLISHING is false; live publishing is blocked."
    return True, "PERMITTED"


def reject_self_approval(creator_employee_id: str, approver_employee_id: str) -> tuple[bool, str]:
    """Separates proposal/creation authority from independent approval authority."""
    if creator_employee_id and approver_employee_id and creator_employee_id == approver_employee_id:
        return False, f"SELF_APPROVAL_BLOCKED: {creator_employee_id} cannot approve its own output."
    return True, "INDEPENDENT_APPROVER_VERIFIED"


def reject_canonical_replacement(action_description: str, target_path: str = "") -> tuple[bool, str]:
    """Prevents generated frames or any agent recommendation from overwriting immutable canonical cat photos."""
    t_norm = str(target_path or "").replace("\\", "/").lower()
    desc = str(action_description or "").lower()
    if "/studio/characters/" in t_norm or "/public/characters/" in t_norm:
        return False, "CANONICAL_IDENTITY_LOCKED: Overwriting canonical real cat reference photos is strictly forbidden."
    if re.search(r"replace\s+canonical|overwrite\s+zozo|use\s+cartoon\s+cat|replace\s+real\s+reference", desc):
        return False, "CANONICAL_IDENTITY_LOCKED: Canonical real cat identity (photorealistic Zozo/Sambo/Bondoq/Tota) cannot be replaced."
    return True, "CANONICAL_PRESERVED"


CANONICAL_GEMINI_38_VOICES: dict[str, str] = {
    "zozo": "Aoede",
    "sambo": "Puck",
    "bondoq": "Charon",
    "tota": "Leda",
}
LOCKED_GEMINI_TTS_MODEL = "gemini-3.8-flash-tts"
ALLOWED_GEMINI_38_TTS_MODELS = {"gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"}


def enforce_canonical_voice_lock(character_id: str, model_name: str, voice_name: str) -> tuple[bool, str]:
    """Founder Voice Lock: ALL 4 canonical characters MUST strictly use Gemini 3.8 Flash TTS family with their locked voice."""
    cid = str(character_id or "").strip().lower()
    expected_voice = CANONICAL_GEMINI_38_VOICES.get(cid)
    if not expected_voice:
        return True, "NON_CANONICAL_CHARACTER"
    if str(model_name or "").strip().lower() not in ALLOWED_GEMINI_38_TTS_MODELS:
        return False, f"VOICE_MODEL_LOCK_VIOLATION: {cid} MUST use Gemini 3.8 Flash TTS, got '{model_name}'."
    if str(voice_name or "").strip() != expected_voice:
        return False, f"VOICE_TIMBRE_LOCK_VIOLATION: {cid} MUST use voice '{expected_voice}', got '{voice_name}'."
    return True, f"VOICE_LOCK_VERIFIED:{model_name}:{expected_voice}"
