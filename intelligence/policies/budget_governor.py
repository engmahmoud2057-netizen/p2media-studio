"""P2Media V5 Zero-Cost Intelligence Budget Governor ($0 Hard Additional Financial Ceiling).

Tracks and transactionally governs across ALL employees and nested ADK delegations:
  - Global LLM requests (hard cap e.g. 35/Short, 70/2 Shorts)
  - Input / output / thinking tokens
  - Tool calls & delegation depth (anti-loop!)
  - Concurrent quota reservations (thread-safe atomic locks)
  - Provider circuit breakers (Gemini / Cloudflare FLUX / HF ZeroGPU / D1)
  - Strictly blocks paid upgrades or paid fallbacks ($0.00 hard cap!).
"""
from __future__ import annotations

import threading
import time
import uuid
from dataclasses import dataclass, field
from typing import Any

from .security import FORBIDDEN_PAID_UPGRADE_PATTERNS

# Verified Free-Tier Daily Production Envelope for Shorts-Only Cadence ($0.00 hard spend):
# Measured live on P2Media Studio (EP_ARTIST_ZOZO_ABDO_WAN22_CLOUD_GPU + DAY005):
#   - 5 scenes per Short (~20–25s vertical video — optimal Shorts retention & quota safety!)
#   - Cloudflare FLUX.2 Klein 4B: ~109.57 Neurons/scene -> ~547.85/Short, ~1,095.70 for 2 Shorts (12.2% of 9,000 safe cap)
#   - Gemini 3.8 Acting TTS (flash-tts 10 RPD + flash-lite-tts 10 RPD = 20 RPD): 5 lines/Short -> 10/20 for 2 Shorts (50%)
#   - HF ZeroGPU (prithivMLmods/Wan2.2-Fast): ~20.63s/scene -> ~103.15s/Short, ~206.30s for 2 Shorts (69% of 300s free pool; 0s audio!)
SHORTS_STRATEGY_MODE = "shorts_only_2_per_day"
SHORTS_DAILY_TARGET = 2
SHORTS_SCENES_PER_EPISODE = 5
EST_FLUX_NEURONS_PER_SCENE = 109.57
EST_ZEROGPU_SEC_PER_SCENE = 20.63
EST_ZEROGPU_MIN_SAFE_SEC_PER_SHORT = 105.0  # ~103.15s live measured for 5 scenes
EST_GEMINI_TTS_LINES_PER_SHORT = 5
DAILY_GEMINI_38_FREE_TTS_LINES = 20
DAILY_HF_ZEROGPU_FREE_SEC = 300.0
DAILY_HF_ZEROGPU_SAFE_CEILING_SEC = 270.0


@dataclass
class ProviderCircuitBreaker:
    provider: str
    failure_threshold: int = 3
    cooldown_sec: float = 120.0
    consecutive_failures: int = 0
    opened_at: float = 0.0
    last_error: str = ""

    def is_open(self) -> bool:
        if self.consecutive_failures < self.failure_threshold:
            return False
        if (time.time() - self.opened_at) >= self.cooldown_sec:
            # Half-open recovery probe permitted
            return False
        return True

    def record_success(self) -> None:
        self.consecutive_failures = 0
        self.opened_at = 0.0
        self.last_error = ""

    def record_failure(self, err: str) -> None:
        self.consecutive_failures += 1
        self.last_error = str(err)[:200]
        if self.consecutive_failures >= self.failure_threshold:
            self.opened_at = time.time()


@dataclass
class ZeroCostIntelligenceGovernor:
    max_llm_calls: int = 35
    emergency_llm_reserve: int = 5
    max_total_tokens: int = 180_000
    max_tool_calls: int = 80
    max_delegation_depth: int = 3
    max_concurrent_requests: int = 4
    max_image_neurons_ceiling: float = 9000.0
    hard_additional_spend_usd: float = 0.0

    # Live counters
    llm_calls_used: int = 0
    llm_calls_reserved: int = 0
    input_tokens_used: int = 0
    output_tokens_used: int = 0
    thinking_tokens_used: int = 0
    tool_calls_used: int = 0
    retries_used: int = 0
    image_neurons_used: float = 0.0
    image_neurons_reserved: float = 0.0
    actual_paid_spend_usd: float = 0.0
    active_concurrent: int = 0
    reservations: dict[str, dict[str, Any]] = field(default_factory=dict)
    circuits: dict[str, ProviderCircuitBreaker] = field(default_factory=dict)
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False)

    def get_breaker(self, provider: str) -> ProviderCircuitBreaker:
        with self._lock:
            if provider not in self.circuits:
                self.circuits[provider] = ProviderCircuitBreaker(provider=provider)
            return self.circuits[provider]

    def reject_paid_recommendation(self, text: str) -> tuple[bool, str]:
        for pat in FORBIDDEN_PAID_UPGRADE_PATTERNS:
            if pat.search(str(text or "")):
                return False, "BUDGET_BLOCKED: Paid upgrade/billing recommendation strictly rejected ($0.00 hard limit)."
        return True, "ZERO_COST_COMPLIANT"

    def reserve_llm_call(
        self,
        *,
        employee_id: str,
        purpose: str,
        estimated_tokens: int = 2500,
        delegation_depth: int = 0,
        is_emergency: bool = False,
    ) -> dict[str, Any]:
        with self._lock:
            if delegation_depth > self.max_delegation_depth:
                return {
                    "ok": False,
                    "status": "LOOP_BLOCKED",
                    "reason": f"Delegation depth {delegation_depth} exceeds max_delegation_depth ({self.max_delegation_depth}).",
                }
            if self.active_concurrent >= self.max_concurrent_requests:
                return {
                    "ok": False,
                    "status": "CONCURRENCY_LIMITED",
                    "reason": f"Concurrent inference limit reached ({self.active_concurrent}/{self.max_concurrent_requests}).",
                }
            eff_cap = self.max_llm_calls if is_emergency else max(1, self.max_llm_calls - self.emergency_llm_reserve)
            if (self.llm_calls_used + self.llm_calls_reserved + 1) > eff_cap:
                return {
                    "ok": False,
                    "status": "BUDGET_BLOCKED",
                    "reason": f"Global LLM call limit reached ({self.llm_calls_used + self.llm_calls_reserved}/{eff_cap}; reserve={self.emergency_llm_reserve}).",
                }
            total_toks = self.input_tokens_used + self.output_tokens_used + self.thinking_tokens_used
            if (total_toks + estimated_tokens) > self.max_total_tokens:
                return {
                    "ok": False,
                    "status": "BUDGET_BLOCKED",
                    "reason": f"Global token budget reached ({total_toks}/{self.max_total_tokens}).",
                }
            res_id = f"LLM-{uuid.uuid4().hex[:10].upper()}"
            self.llm_calls_reserved += 1
            self.active_concurrent += 1
            self.reservations[res_id] = {
                "kind": "llm",
                "employee_id": employee_id,
                "purpose": purpose,
                "status": "RESERVED",
                "ts": time.time(),
            }
            return {"ok": True, "status": "RESERVED", "reservation_id": res_id}

    def reconcile_llm_call(
        self,
        reservation_id: str,
        *,
        succeeded: bool = True,
        input_tokens: int = 0,
        output_tokens: int = 0,
        thinking_tokens: int = 0,
        is_retry: bool = False,
    ) -> dict[str, Any]:
        with self._lock:
            rec = self.reservations.get(reservation_id)
            if not rec or rec["status"] != "RESERVED":
                return {"ok": True, "idempotent": True}
            self.llm_calls_reserved = max(0, self.llm_calls_reserved - 1)
            self.active_concurrent = max(0, self.active_concurrent - 1)
            if succeeded:
                self.llm_calls_used += 1
                self.input_tokens_used += max(0, int(input_tokens))
                self.output_tokens_used += max(0, int(output_tokens))
                self.thinking_tokens_used += max(0, int(thinking_tokens))
                rec["status"] = "RECONCILED"
            else:
                if is_retry:
                    self.retries_used += 1
                rec["status"] = "RELEASED"
            return {"ok": True, "status": rec["status"]}

    def reserve_image_neurons(self, neurons: float, episode_id: str, scene_index: int) -> dict[str, Any]:
        with self._lock:
            if (self.image_neurons_used + self.image_neurons_reserved + neurons) > self.max_image_neurons_ceiling:
                return {
                    "ok": False,
                    "status": "BUDGET_BLOCKED",
                    "reason": f"Image neuron ceiling reached ({self.image_neurons_used + self.image_neurons_reserved:.1f}/{self.max_image_neurons_ceiling:.1f}).",
                }
            res_id = f"IMG-{uuid.uuid4().hex[:10].upper()}"
            self.image_neurons_reserved += float(neurons)
            self.reservations[res_id] = {
                "kind": "image",
                "episode_id": episode_id,
                "scene_index": scene_index,
                "neurons": float(neurons),
                "status": "RESERVED",
            }
            return {"ok": True, "status": "RESERVED", "reservation_id": res_id}

    def reconcile_image_neurons(self, reservation_id: str, *, succeeded: bool) -> dict[str, Any]:
        with self._lock:
            rec = self.reservations.get(reservation_id)
            if not rec or rec["status"] != "RESERVED":
                return {"ok": True, "idempotent": True}
            n = float(rec.get("neurons") or 0.0)
            self.image_neurons_reserved = max(0.0, self.image_neurons_reserved - n)
            if succeeded:
                self.image_neurons_used += n
                rec["status"] = "RECONCILED"
            else:
                rec["status"] = "RELEASED"
            return {"ok": True, "status": rec["status"]}

    def sync_provider_exhaustion(self, provider: str, reason: str) -> None:
        """Handles Scenario #5: When external provider (e.g. Cloudflare 4006) reports exhaustion even if local ledger shows headroom!"""
        with self._lock:
            if provider == "cloudflare_workers_ai":
                self.image_neurons_used = self.max_image_neurons_ceiling
                self.image_neurons_reserved = 0.0
            br = self.circuits.setdefault(provider, ProviderCircuitBreaker(provider=provider))
            br.consecutive_failures = br.failure_threshold
            br.opened_at = time.time()
            br.last_error = f"EXTERNAL_EXHAUSTION: {reason[:160]}"

    def record_tool_call(self) -> tuple[bool, str]:
        with self._lock:
            if self.tool_calls_used >= self.max_tool_calls:
                return False, f"BUDGET_BLOCKED: Max tool calls reached ({self.tool_calls_used}/{self.max_tool_calls})."
            self.tool_calls_used += 1
            return True, "OK"

    def remaining_llm_calls(self, include_reserve: bool = False) -> int:
        with self._lock:
            cap = self.max_llm_calls if include_reserve else max(1, self.max_llm_calls - self.emergency_llm_reserve)
            return max(0, cap - self.llm_calls_used - self.llm_calls_reserved)

    def recommend_daily_shorts_target(
        self,
        *,
        available_image_neurons: float = 9000.0,
        available_zerogpu_sec: float = DAILY_HF_ZEROGPU_FREE_SEC,
        available_gemini_tts_lines: int = DAILY_GEMINI_38_FREE_TTS_LINES,
        scenes_per_short: int = SHORTS_SCENES_PER_EPISODE,
        require_gpu: bool = True,
    ) -> dict[str, Any]:
        """Computes sustainable daily Short count (0, 1, or 2 Shorts/day) strictly inside $0 free quotas.
        ZeroGPU quota is reserved 100% for Wan2.2-Fast video animation (0s spent on audio!)."""
        scenes = max(4, min(6, int(scenes_per_short)))
        neurons_per_short = round(scenes * EST_FLUX_NEURONS_PER_SCENE, 2)
        zerogpu_per_short = round(max(EST_ZEROGPU_MIN_SAFE_SEC_PER_SHORT, scenes * EST_ZEROGPU_SEC_PER_SCENE), 2)
        tts_per_short = scenes

        by_neurons = int(max(0.0, float(available_image_neurons)) // neurons_per_short)
        by_tts = int(max(0, int(available_gemini_tts_lines)) // tts_per_short)
        by_llm = 2 if self.remaining_llm_calls() >= 20 else (1 if self.remaining_llm_calls() >= 4 else 0)
        by_gpu = int(max(0.0, float(available_zerogpu_sec)) // zerogpu_per_short) if require_gpu else SHORTS_DAILY_TARGET

        limits = {
            "cloudflare_flux_neurons": by_neurons,
            "gemini_38_tts_lines": by_tts,
            "llm_calls": by_llm,
            "hf_zerogpu_video_sec": by_gpu,
        }
        target_shorts = max(0, min(SHORTS_DAILY_TARGET, *limits.values()))
        limiting = [k for k, v in limits.items() if v == min(limits.values())]

        return {
            "strategy_mode": SHORTS_STRATEGY_MODE,
            "format": "short",
            "scenes_per_short": scenes,
            "target_shorts": target_shorts,
            "zerogpu_audio_sec_budget": 0.0,
            "limiting_resources": limiting if target_shorts < SHORTS_DAILY_TARGET else [],
            "per_short_estimate": {
                "cf_neurons": neurons_per_short,
                "gemini_38_tts_lines": tts_per_short,
                "hf_zerogpu_sec": zerogpu_per_short if require_gpu else 0.0,
                "paid_usd": 0.0,
            },
            "daily_total_estimate": {
                "cf_neurons": round(target_shorts * neurons_per_short, 2),
                "gemini_38_tts_lines": target_shorts * tts_per_short,
                "hf_zerogpu_sec": round(target_shorts * zerogpu_per_short, 2) if require_gpu else 0.0,
                "paid_usd": 0.0,
            },
            "status": "OK_2_SHORTS" if target_shorts == 2 else ("SCALED_TO_1_SHORT" if target_shorts == 1 else "PAUSED_QUOTA"),
        }

    def summary(self) -> dict[str, Any]:
        with self._lock:
            return {
                "hard_additional_spend_usd": self.hard_additional_spend_usd,
                "actual_paid_spend_usd": self.actual_paid_spend_usd,
                "llm_calls_used": self.llm_calls_used,
                "llm_calls_reserved": self.llm_calls_reserved,
                "llm_calls_limit": self.max_llm_calls,
                "emergency_reserve": self.emergency_llm_reserve,
                "input_tokens_used": self.input_tokens_used,
                "output_tokens_used": self.output_tokens_used,
                "thinking_tokens_used": self.thinking_tokens_used,
                "tool_calls_used": self.tool_calls_used,
                "tool_calls_limit": self.max_tool_calls,
                "retries_used": self.retries_used,
                "image_neurons_used": round(self.image_neurons_used, 2),
                "image_neurons_ceiling": self.max_image_neurons_ceiling,
                "open_circuit_breakers": [k for k, v in self.circuits.items() if v.is_open()],
            }
