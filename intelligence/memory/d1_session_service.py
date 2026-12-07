"""P2Media V5 Persistent Shared Company Memory & ADK Session Adapter (Cloudflare D1 + Durable SQLite).

Strictly separates 5 memory scopes:
  1. short_term_context          (ephemeral per-run working state, compacted automatically)
  2. episode_memory              (concepts, scripts, storyboards, QA failures, checkpoints)
  3. employee_operational_memory (per-employee lessons, provider reliability, corrective actions)
  4. company_strategy_memory     (hypotheses, audience outcomes, strategy revisions)
  5. canonical_character_identity (IMMUTABLE read-only real photorealistic cat references — NEVER overwritten!)

Syncs cleanly with existing Cloudflare D1 (/api/memory) when online and persists durably in SQLite
across separate GitHub Actions / subprocess executions (NEVER relies solely on InMemorySessionService!).
"""
from __future__ import annotations

import datetime
import json
import os
import sqlite3
import urllib.request
from pathlib import Path
from typing import Any

from google.adk.sessions import InMemorySessionService

from ..policies.security import redact_secrets, reject_canonical_replacement, sanitize_untrusted_text

ROOT = Path(__file__).resolve().parents[2]
DNA_REGISTRY_PATH = ROOT / "studio" / "character_dna_registry.json"
DEFAULT_SQLITE_PATH = ROOT / "studio" / "out" / "v5_company_memory.sqlite"

VALID_SCOPES = {
    "short_term_context",
    "episode_memory",
    "employee_operational_memory",
    "company_strategy_memory",
}


class D1CompanyMemoryStore:
    """Durable multi-scope company memory backed by SQLite + authenticated Cloudflare D1 sync."""

    def __init__(self, db_path: Path | None = None, *, sync_d1: bool = True) -> None:
        self.db_path = Path(db_path or DEFAULT_SQLITE_PATH)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.sync_d1 = sync_d1
        self._init_db()

    def _conn(self) -> sqlite3.Connection:
        con = sqlite3.connect(str(self.db_path), timeout=15)
        con.row_factory = sqlite3.Row
        return con

    def _init_db(self) -> None:
        with self._conn() as con:
            con.executescript(
                """
                CREATE TABLE IF NOT EXISTS adk_sessions (
                    session_id TEXT PRIMARY KEY,
                    run_id TEXT NOT NULL,
                    app_name TEXT NOT NULL,
                    user_id TEXT NOT NULL,
                    state_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS company_memory_entries (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    scope TEXT NOT NULL,
                    channel_id TEXT NOT NULL,
                    employee_id TEXT NOT NULL,
                    episode_id TEXT DEFAULT '',
                    title TEXT NOT NULL,
                    content_json TEXT NOT NULL,
                    importance INTEGER NOT NULL DEFAULT 5,
                    source_freshness TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_mem_scope_chan ON company_memory_entries(scope, channel_id, created_at DESC);
                CREATE TABLE IF NOT EXISTS company_concepts (
                    concept_id TEXT PRIMARY KEY,
                    episode_id TEXT DEFAULT '',
                    status TEXT NOT NULL,
                    title_ar TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS learning_hypotheses (
                    hypothesis_id TEXT PRIMARY KEY,
                    channel_id TEXT NOT NULL,
                    statement TEXT NOT NULL,
                    evidence_json TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'OPEN',
                    uncertainty TEXT NOT NULL DEFAULT 'high_small_sample',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                """
            )

    def get_immutable_canonical_identity(self) -> dict[str, Any]:
        """Scope 5 (READ-ONLY): Returns canonical real photorealistic cat identities. NEVER auto-promoted!"""
        if DNA_REGISTRY_PATH.exists():
            data = json.loads(DNA_REGISTRY_PATH.read_text(encoding="utf-8"))
        else:
            data = {"auto_promote_generated_frames": False, "characters": {}}
        data["auto_promote_generated_frames"] = False
        data["photorealistic_only_no_cartoon"] = True
        data["reference_role"] = "identity_conditioning_only"
        return data

    def save_session_state(self, session_id: str, run_id: str, app_name: str, user_id: str, state: dict[str, Any]) -> dict[str, Any]:
        now = datetime.datetime.now(datetime.timezone.utc).isoformat()
        safe_json = redact_secrets(json.dumps(state, ensure_ascii=False))
        with self._conn() as con:
            con.execute(
                """INSERT INTO adk_sessions (session_id, run_id, app_name, user_id, state_json, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?)
                   ON CONFLICT(session_id) DO UPDATE SET
                     run_id=excluded.run_id, state_json=excluded.state_json, updated_at=excluded.updated_at""",
                (session_id, run_id, app_name, user_id, safe_json, now),
            )
        return {"ok": True, "session_id": session_id, "run_id": run_id, "updated_at": now}

    def load_session_state(self, session_id: str) -> dict[str, Any] | None:
        with self._conn() as con:
            row = con.execute("SELECT * FROM adk_sessions WHERE session_id = ?", (session_id,)).fetchone()
        if not row:
            return None
        return {
            "session_id": row["session_id"],
            "run_id": row["run_id"],
            "app_name": row["app_name"],
            "user_id": row["user_id"],
            "state": json.loads(row["state_json"] or "{}"),
            "updated_at": row["updated_at"],
        }

    def write_memory(
        self,
        *,
        scope: str,
        channel_id: str,
        employee_id: str,
        title: str,
        payload: dict[str, Any] | str,
        episode_id: str = "",
        importance: int = 6,
        untrusted_source: bool = False,
    ) -> dict[str, Any]:
        if scope == "canonical_character_identity":
            ok, msg = reject_canonical_replacement("write_memory_canonical", "/studio/characters/")
            return {"ok": False, "status": "PERMISSION_DENIED", "reason": msg}
        if scope not in VALID_SCOPES:
            return {"ok": False, "status": "FAILURE", "reason": f"Invalid memory scope: {scope}"}

        now = datetime.datetime.now(datetime.timezone.utc).isoformat()
        if untrusted_source:
            san = sanitize_untrusted_text(json.dumps(payload, ensure_ascii=False) if isinstance(payload, dict) else str(payload), source=title)
            stored_payload: Any = san
        else:
            stored_payload = json.loads(redact_secrets(json.dumps(payload, ensure_ascii=False))) if isinstance(payload, dict) else redact_secrets(str(payload))

        content_str = json.dumps(stored_payload, ensure_ascii=False)
        with self._conn() as con:
            cur = con.execute(
                """INSERT INTO company_memory_entries
                   (scope, channel_id, employee_id, episode_id, title, content_json, importance, source_freshness, created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (scope, channel_id, employee_id, episode_id, redact_secrets(title)[:140], content_str, int(importance), now, now),
            )
            entry_id = cur.lastrowid

        d1_synced = False
        if self.sync_d1 and scope in ("employee_operational_memory", "company_strategy_memory"):
            d1_synced = self._sync_entry_to_d1(channel_id, employee_id, scope, title, content_str, importance, episode_id)
        return {"ok": True, "status": "SUCCESS", "entry_id": entry_id, "scope": scope, "d1_synced": d1_synced}

    def _sync_entry_to_d1(
        self, channel_id: str, employee_id: str, scope: str, title: str, content_str: str, importance: int, episode_id: str
    ) -> bool:
        base = os.environ.get("CREATOR_OS_BASE_URL", "").strip().rstrip("/")
        key = os.environ.get("STUDIO_BRIDGE_KEY", "").strip()
        if not (base and key):
            return False
        try:
            body = {
                "channel_id": channel_id,
                "agent_id": employee_id,
                "memory_type": "strategy_directive" if scope == "company_strategy_memory" else "operational_lesson",
                "title_ar": title[:120],
                "lesson_ar": content_str[:420],
                "importance": min(10, max(1, int(importance))),
                "source_episode_id": episode_id,
            }
            req = urllib.request.Request(
                f"{base}/api/memory",
                data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
                headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json", "User-Agent": "P2Media-V5-ADK/1.0"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=12) as r:
                return 200 <= r.status < 300
        except Exception:
            return False

    def retrieve_relevant_memory(
        self,
        *,
        channel_id: str = "zozo_crew",
        scopes: list[str] | None = None,
        query: str = "",
        limit: int = 6,
    ) -> list[dict[str, Any]]:
        """Retrieves bounded, relevance-ranked memory (NEVER dumps full company history into a single prompt!)."""
        use_scopes = [s for s in (scopes or list(VALID_SCOPES)) if s in VALID_SCOPES]
        if not use_scopes:
            return []
        placeholders = ",".join("?" for _ in use_scopes)
        with self._conn() as con:
            rows = con.execute(
                f"""SELECT * FROM company_memory_entries
                    WHERE channel_id = ? AND scope IN ({placeholders})
                    ORDER BY importance DESC, id DESC LIMIT 60""",
                [channel_id, *use_scopes],
            ).fetchall()

        q_tokens = {tok.lower() for tok in str(query or "").split() if len(tok) >= 2}
        scored: list[tuple[float, dict[str, Any]]] = []
        for r in rows:
            blob = f"{r['title']} {r['content_json']}".lower()
            overlap = sum(1.0 for tok in q_tokens if tok in blob) if q_tokens else 0.0
            score = overlap * 3.0 + float(r["importance"]) * 0.5
            scored.append((
                score,
                {
                    "id": r["id"],
                    "scope": r["scope"],
                    "employee_id": r["employee_id"],
                    "episode_id": r["episode_id"],
                    "title": r["title"],
                    "content": json.loads(r["content_json"] or "{}"),
                    "importance": r["importance"],
                    "freshness_utc": r["source_freshness"],
                },
            ))
        scored.sort(key=lambda x: x[0], reverse=True)
        return [item for _, item in scored[: max(1, min(12, int(limit)))]]

    def record_concept(self, concept_id: str, status: str, title_ar: str, payload: dict[str, Any], episode_id: str = "") -> None:
        now = datetime.datetime.now(datetime.timezone.utc).isoformat()
        with self._conn() as con:
            con.execute(
                """INSERT INTO company_concepts (concept_id, episode_id, status, title_ar, payload_json, created_at)
                   VALUES (?, ?, ?, ?, ?, ?)
                   ON CONFLICT(concept_id) DO UPDATE SET status=excluded.status, payload_json=excluded.payload_json, episode_id=excluded.episode_id""",
                (concept_id, episode_id, status, title_ar[:140], redact_secrets(json.dumps(payload, ensure_ascii=False)), now),
            )

    def compact_memory(self, keep_short_term: int = 20, keep_per_scope: int = 120) -> dict[str, int]:
        """Retention & compaction policy so memory stays fast and bounded across months of GitHub Actions runs."""
        deleted = 0
        with self._conn() as con:
            for scope, cap in [("short_term_context", keep_short_term), ("episode_memory", keep_per_scope), ("employee_operational_memory", keep_per_scope)]:
                cur = con.execute(
                    """DELETE FROM company_memory_entries
                       WHERE scope = ? AND id NOT IN (
                         SELECT id FROM company_memory_entries WHERE scope = ? ORDER BY importance DESC, id DESC LIMIT ?
                       )""",
                    (scope, scope, cap),
                )
                deleted += max(0, cur.rowcount or 0)
        return {"compacted_entries_removed": deleted}

    async def build_hydrated_adk_session_service(self, app_name: str, user_id: str, session_id: str) -> tuple[InMemorySessionService, dict[str, Any]]:
        """Hydrates an ADK SessionService from durable SQLite/D1 state so ADK Runner resumes cleanly across runs."""
        svc = InMemorySessionService()
        saved = self.load_session_state(session_id)
        initial_state = (saved or {}).get("state") or {}
        await svc.create_session(app_name=app_name, user_id=user_id, session_id=session_id, state=initial_state)
        return svc, initial_state
