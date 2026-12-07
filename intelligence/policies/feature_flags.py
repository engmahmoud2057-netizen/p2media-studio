"""Feature flags governing P2Media V5 Google ADK rollout and strict safety defaults."""
from __future__ import annotations

import os
from dataclasses import asdict, dataclass


def _env_bool(name: str, default: bool) -> bool:
    raw = os.environ.get(name, "").strip().lower()
    if not raw:
        return default
    return raw in ("1", "true", "yes", "on")


@dataclass(frozen=True)
class V5FeatureFlags:
    ENABLE_ADK_INTELLIGENCE: bool = True
    ENABLE_ADK_SHADOW_MODE: bool = True
    ENABLE_DYNAMIC_DELEGATION: bool = True
    ENABLE_AGENT_EVALUATION: bool = True
    ENABLE_AUTONOMOUS_CREATIVE_SELECTION: bool = True
    ENABLE_ORGANIZATIONAL_LEARNING: bool = True
    # Hard safety invariant: publishing stays OFF during all V5 experiments & acceptance testing!
    ENABLE_LIVE_PUBLISHING: bool = False

    @classmethod
    def from_env(cls) -> "V5FeatureFlags":
        return cls(
            ENABLE_ADK_INTELLIGENCE=_env_bool("ENABLE_ADK_INTELLIGENCE", True),
            ENABLE_ADK_SHADOW_MODE=_env_bool("ENABLE_ADK_SHADOW_MODE", True),
            ENABLE_DYNAMIC_DELEGATION=_env_bool("ENABLE_DYNAMIC_DELEGATION", True),
            ENABLE_AGENT_EVALUATION=_env_bool("ENABLE_AGENT_EVALUATION", True),
            ENABLE_AUTONOMOUS_CREATIVE_SELECTION=_env_bool("ENABLE_AUTONOMOUS_CREATIVE_SELECTION", True),
            ENABLE_ORGANIZATIONAL_LEARNING=_env_bool("ENABLE_ORGANIZATIONAL_LEARNING", True),
            ENABLE_LIVE_PUBLISHING=_env_bool("ENABLE_LIVE_PUBLISHING", False),
        )

    def to_dict(self) -> dict[str, bool]:
        return asdict(self)
