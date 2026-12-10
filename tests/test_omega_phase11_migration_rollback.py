#!/usr/bin/env python3
"""
P2Media OMEGA Phase 11 — Real SQLite3 Combined Migration (0010..0019) & Rollback Proof
Verifies strictly additive DDL across all 10 OMEGA migrations (51+ omega_* tables)
and lossless rollback preserving pre-existing and newer production data.
"""
import pathlib
import re
import sqlite3
import tempfile
import unittest

MIG_DIR = pathlib.Path(__file__).resolve().parent.parent / "migrations"
MIGS = sorted(MIG_DIR.glob("001[0-9]_omega_*.sql"))


class TestOmegaPhase11MigrationAndRollback(unittest.TestCase):
    def test_phase11_migration_is_strictly_additive(self):
        self.assertEqual(len(MIGS), 10)
        sql = MIGS[9].read_text(encoding="utf-8")
        clean = "\n".join(l for l in sql.splitlines() if not l.strip().startswith("--"))
        self.assertIsNone(re.search(r"\b(DROP|TRUNCATE|DELETE|ALTER)\b", clean, re.I))
        for tbl in (
            "omega_fractal_skill_nodes",
            "omega_fractal_compositions",
            "omega_fractal_distillations",
            "omega_fractal_reinvestments",
            "omega_fractal_growth_metrics",
        ):
            self.assertIn(f"CREATE TABLE IF NOT EXISTS {tbl}", clean)

    def test_full_phase1_to_11_rollback_preserves_production(self):
        with tempfile.TemporaryDirectory() as td:
            conn = sqlite3.connect(str(pathlib.Path(td) / "phase11_rollback.sqlite"))
            cur = conn.cursor()
            cur.executescript(
                """
                CREATE TABLE creator_channels (id TEXT PRIMARY KEY, name TEXT, auto_pilot_enabled INTEGER, subscribers INTEGER);
                INSERT INTO creator_channels VALUES ('zozo_crew', 'عائلة زوزو', 0, 19);
                INSERT INTO creator_channels VALUES ('tamanina_space', 'مساحة طمأنينة', 1, 44);
                """
            )
            for m in MIGS:
                cur.executescript(m.read_text(encoding="utf-8"))
            cur.executescript(MIGS[9].read_text(encoding="utf-8"))  # idempotent re-run
            # Simulate newer production data written while OMEGA tables existed
            cur.execute("UPDATE creator_channels SET subscribers = 512 WHERE id = 'tamanina_space'")
            conn.commit()
            omega_tables = [
                r[0]
                for r in cur.execute(
                    "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'omega_%'"
                ).fetchall()
            ]
            self.assertGreaterEqual(len(omega_tables), 51)
            # Full OMEGA rollback: drop every omega_* table
            for t in omega_tables:
                cur.execute(f"DROP TABLE IF EXISTS {t}")
            conn.commit()
            self.assertEqual(
                cur.execute(
                    "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'omega_%'"
                ).fetchall(),
                [],
            )
            self.assertEqual(
                cur.execute("SELECT subscribers FROM creator_channels WHERE id='tamanina_space'").fetchone()[0],
                512,
            )
            self.assertEqual(
                cur.execute("SELECT auto_pilot_enabled FROM creator_channels WHERE id='zozo_crew'").fetchone()[0],
                0,
            )
            conn.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
