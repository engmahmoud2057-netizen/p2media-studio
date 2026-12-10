#!/usr/bin/env python3
"""
P2Media OMEGA Phase 2 — Real SQLite3 Combined Migration (0010 + 0011) & Rollback Preservation Proof
"""
import pathlib
import re
import sqlite3
import tempfile
import unittest

MIG_DIR = pathlib.Path(__file__).resolve().parent.parent / "migrations"
MIG_10 = MIG_DIR / "0010_omega_phase1_foundation.sql"
MIG_11 = MIG_DIR / "0011_omega_phase2_collective_brain.sql"

ALL_OMEGA_TABLES = [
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
    "omega_knowledge",
    "omega_curiosity_discoveries",
    "omega_collab_events",
    "omega_collab_proposals",
]


class TestOmegaPhase2MigrationAndRollback(unittest.TestCase):
    def test_phase2_migration_is_strictly_additive(self):
        sql = MIG_11.read_text(encoding="utf-8")
        clean_sql = "\n".join(line for line in sql.splitlines() if not line.strip().startswith("--"))
        self.assertIsNone(re.search(r"\b(DROP|TRUNCATE|DELETE|ALTER)\b", clean_sql, re.I))
        for tbl in ALL_OMEGA_TABLES[-4:]:
            self.assertIn(f"CREATE TABLE IF NOT EXISTS {tbl}", clean_sql)

    def test_combined_rollback_preserves_production_data(self):
        with tempfile.TemporaryDirectory() as td:
            conn = sqlite3.connect(str(pathlib.Path(td) / "phase2_rollback.sqlite"))
            cur = conn.cursor()
            cur.executescript(
                """
                CREATE TABLE creator_channels (id TEXT PRIMARY KEY, name TEXT, auto_pilot_enabled INTEGER, subscribers INTEGER);
                CREATE TABLE creator_episodes (id TEXT PRIMARY KEY, channel_id TEXT, title_ar TEXT, publish_status TEXT);
                INSERT INTO creator_channels VALUES ('zozo_crew', 'عائلة زوزو', 0, 19);
                INSERT INTO creator_channels VALUES ('tamanina_space', 'مساحة طمأنينة', 1, 41);
                """
            )
            cur.executescript(MIG_10.read_text(encoding="utf-8"))
            cur.executescript(MIG_11.read_text(encoding="utf-8"))
            cur.executescript(MIG_11.read_text(encoding="utf-8"))  # idempotent re-run
            # Newer production episode written while Phase 2 tables exist
            cur.execute("INSERT INTO creator_episodes VALUES ('EP-DEC10-LIVE', 'tamanina_space', 'حلقة الصباح', 'published_youtube_verified')")
            conn.commit()
            # Full OMEGA rollback
            for tbl in ALL_OMEGA_TABLES:
                cur.execute(f"DROP TABLE IF EXISTS {tbl}")
            conn.commit()
            tables = {r[0] for r in cur.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
            for tbl in ALL_OMEGA_TABLES:
                self.assertNotIn(tbl, tables)
            self.assertEqual(cur.execute("SELECT COUNT(*) FROM creator_episodes WHERE id='EP-DEC10-LIVE'").fetchone()[0], 1)
            self.assertEqual(cur.execute("SELECT auto_pilot_enabled FROM creator_channels WHERE id='zozo_crew'").fetchone()[0], 0)
            conn.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
