#!/usr/bin/env python3
"""
P2Media OMEGA Phase 5 — Real SQLite3 Combined Migration (0010..0014) & Rollback Proof
"""
import pathlib
import re
import sqlite3
import tempfile
import unittest

MIG_DIR = pathlib.Path(__file__).resolve().parent.parent / "migrations"
MIGS = [
    MIG_DIR / "0010_omega_phase1_foundation.sql",
    MIG_DIR / "0011_omega_phase2_collective_brain.sql",
    MIG_DIR / "0012_omega_phase3_creative_evolution.sql",
    MIG_DIR / "0013_omega_phase4_artificial_scientist.sql",
    MIG_DIR / "0014_omega_phase5_bounded_recursive.sql",
]


class TestOmegaPhase5MigrationAndRollback(unittest.TestCase):
    def test_phase5_migration_is_strictly_additive(self):
        sql = MIGS[4].read_text(encoding="utf-8")
        clean = "\n".join(l for l in sql.splitlines() if not l.strip().startswith("--"))
        self.assertIsNone(re.search(r"\b(DROP|TRUNCATE|DELETE|ALTER)\b", clean, re.I))
        for tbl in (
            "omega_strategy_genomes",
            "omega_curriculum_challenges",
            "omega_champion_challenger_runs",
            "omega_proposed_skills",
            "omega_ablation_reports",
        ):
            self.assertIn(f"CREATE TABLE IF NOT EXISTS {tbl}", clean)

    def test_full_phase1_to_5_rollback_preserves_production(self):
        with tempfile.TemporaryDirectory() as td:
            conn = sqlite3.connect(str(pathlib.Path(td) / "phase5_rollback.sqlite"))
            cur = conn.cursor()
            cur.executescript(
                """
                CREATE TABLE creator_channels (id TEXT PRIMARY KEY, name TEXT, auto_pilot_enabled INTEGER, subscribers INTEGER);
                INSERT INTO creator_channels VALUES ('zozo_crew', 'عائلة زوزو', 0, 19);
                INSERT INTO creator_channels VALUES ('tamanina_space', 'مساحة طمأنينة', 1, 41);
                """
            )
            for m in MIGS:
                cur.executescript(m.read_text(encoding="utf-8"))
            cur.executescript(MIGS[4].read_text(encoding="utf-8"))  # idempotent re-run
            cur.execute("UPDATE creator_channels SET subscribers = 128 WHERE id = 'tamanina_space'")
            conn.commit()
            omega_tables = [r[0] for r in cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'omega_%'").fetchall()]
            self.assertGreaterEqual(len(omega_tables), 30)
            for t in omega_tables:
                cur.execute(f"DROP TABLE IF EXISTS {t}")
            conn.commit()
            self.assertEqual(cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'omega_%'").fetchall(), [])
            self.assertEqual(cur.execute("SELECT subscribers FROM creator_channels WHERE id='tamanina_space'").fetchone()[0], 128)
            self.assertEqual(cur.execute("SELECT auto_pilot_enabled FROM creator_channels WHERE id='zozo_crew'").fetchone()[0], 0)
            conn.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
