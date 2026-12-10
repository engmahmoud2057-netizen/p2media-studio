#!/usr/bin/env python3
"""
P2Media OMEGA Phase 1 — Real SQLite3 Migration, Idempotency & Rollback Preservation Proof
Proves:
  1. migrations/0010_omega_phase1_foundation.sql applies cleanly & idempotently to a realistic P2Media DB.
  2. Migration contains ZERO destructive statements (no DROP/TRUNCATE/ALTER on existing creator_* tables).
  3. Production writes occurring AFTER OMEGA migration survive a full OMEGA rollback 100% intact!
"""
import pathlib
import re
import sqlite3
import tempfile
import unittest


MIGRATION_PATH = pathlib.Path(__file__).resolve().parent.parent / "migrations" / "0010_omega_phase1_foundation.sql"

OMEGA_TABLES = [
    "omega_control_state",
    "omega_evidence_ledger",
    "omega_strategy_registry",
    "omega_experiments",
    "omega_idempotency_keys",
    "omega_events",
    "omega_tasks",
    "omega_execution_leases",
    "omega_resource_reservations",
    "omega_external_reconciliation",
    "omega_audit_log",
]


class TestOmegaPhase1MigrationAndRollback(unittest.TestCase):
    def test_migration_is_strictly_additive_and_non_destructive(self):
        sql = MIGRATION_PATH.read_text(encoding="utf-8")
        # Strip SQL comments before checking DDL verbs
        clean_sql = "\n".join(line for line in sql.splitlines() if not line.strip().startswith("--"))
        self.assertIsNone(re.search(r"\b(DROP|TRUNCATE|DELETE|ALTER)\b", clean_sql, re.I), "Non-additive DDL detected!")
        for tbl in OMEGA_TABLES:
            self.assertIn(f"CREATE TABLE IF NOT EXISTS {tbl}", clean_sql)

    def test_rollback_preserves_preexisting_and_newer_production_data(self):
        sql = MIGRATION_PATH.read_text(encoding="utf-8")
        with tempfile.TemporaryDirectory() as td:
            db_path = pathlib.Path(td) / "isolated_d1_sim.sqlite"
            conn = sqlite3.connect(str(db_path))
            cur = conn.cursor()

            # 1) Seed pre-existing production baseline tables & data
            cur.executescript(
                """
                CREATE TABLE creator_channels (id TEXT PRIMARY KEY, name TEXT, auto_pilot_enabled INTEGER, subscribers INTEGER);
                CREATE TABLE creator_episodes (id TEXT PRIMARY KEY, channel_id TEXT, title_ar TEXT, publish_status TEXT, youtube_video_id TEXT);
                INSERT INTO creator_channels VALUES ('zozo_crew', 'عائلة زوزو', 0, 19);
                INSERT INTO creator_channels VALUES ('tamanina_space', 'مساحة طمأنينة', 1, 41);
                INSERT INTO creator_episodes VALUES ('EP-9F799EBD', 'tamanina_space', 'عمرك سألت نفسك', 'published_youtube_verified', '3Eh7mU9h5bc');
                INSERT INTO creator_episodes VALUES ('EP-2663C57B', 'zozo_crew', 'حلقة زوزو', 'published_youtube_verified', 'cUge9hipQAU');
                """
            )
            conn.commit()

            # 2) Apply OMEGA Phase 1 migration TWICE (proving idempotency!)
            cur.executescript(sql)
            cur.executescript(sql)
            conn.commit()

            # 3) Write experimental OMEGA rows AND NEWER production rows after OMEGA install!
            cur.execute(
                "INSERT INTO omega_control_state VALUES ('global', 0, 0, 0, '', '', NULL, 10, 5, '2026-12-10T09:40:00')"
            )
            cur.execute(
                "INSERT INTO omega_events VALUES ('OMG-EVT-1', 'key-1', 'corr-1', 'tamanina_space', 'TEST', 'AGT-03', '{}', '2026-12-10T09:40:00')"
            )
            # Newer production activity while OMEGA tables exist
            cur.execute("UPDATE creator_channels SET subscribers = 67 WHERE id = 'tamanina_space'")
            cur.execute(
                "INSERT INTO creator_episodes VALUES ('EP-NEW-PROD-DEC10', 'tamanina_space', 'حلقة جديدة بعد التثبيت', 'published_youtube_verified', 'NEW_YT_ID_123')"
            )
            conn.commit()

            # 4) Execute OMEGA Phase 1 Rollback (drop ONLY omega_* tables)
            for tbl in OMEGA_TABLES:
                cur.execute(f"DROP TABLE IF EXISTS {tbl}")
            conn.commit()

            # 5) Verify ALL omega_* tables are cleanly gone AND 100% of pre-existing + newer production rows survived!
            remaining_tables = {r[0] for r in cur.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
            for tbl in OMEGA_TABLES:
                self.assertNotIn(tbl, remaining_tables)
            self.assertIn("creator_channels", remaining_tables)
            self.assertIn("creator_episodes", remaining_tables)

            tam_subs = cur.execute("SELECT subscribers FROM creator_channels WHERE id='tamanina_space'").fetchone()[0]
            zozo_ap = cur.execute("SELECT auto_pilot_enabled FROM creator_channels WHERE id='zozo_crew'").fetchone()[0]
            ep_ids = {r[0] for r in cur.execute("SELECT id FROM creator_episodes").fetchall()}
            self.assertEqual(tam_subs, 67, "Newer production subscriber update MUST survive rollback!")
            self.assertEqual(zozo_ap, 0, "Zozo paused state MUST survive rollback!")
            self.assertEqual(ep_ids, {"EP-9F799EBD", "EP-2663C57B", "EP-NEW-PROD-DEC10"}, "Both baseline and newer episodes MUST survive rollback!")
            conn.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
