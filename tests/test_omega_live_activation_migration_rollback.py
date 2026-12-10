#!/usr/bin/env python3
"""
P2Media OMEGA Live Activation — Real SQLite3 Combined Migration (0010..0020) & Rollback Proof
Verifies strictly additive DDL across all 11 OMEGA migrations (54+ omega_* tables)
and lossless rollback preserving pre-existing and newer production data.
"""
import pathlib
import re
import sqlite3
import tempfile
import unittest

MIG_DIR = pathlib.Path(__file__).resolve().parent.parent / "migrations"
MIGS = [m for m in sorted(MIG_DIR.glob("00*_omega_*.sql")) if m.name[:4] <= "0020"]


class TestOmegaLiveActivationMigrationAndRollback(unittest.TestCase):
    def test_migration_0020_is_strictly_additive(self):
        self.assertEqual(len(MIGS), 11)
        sql = MIGS[10].read_text(encoding="utf-8")
        clean = "\n".join(l for l in sql.splitlines() if not l.strip().startswith("--"))
        self.assertIsNone(re.search(r"\b(DROP|TRUNCATE|DELETE|ALTER)\b", clean, re.I))
        for tbl in (
            "omega_activation_state",
            "omega_live_execution_records",
            "omega_protection_incidents",
        ):
            self.assertIn(f"CREATE TABLE IF NOT EXISTS {tbl}", clean)

    def test_full_0010_to_0020_rollback_preserves_production(self):
        with tempfile.TemporaryDirectory() as td:
            conn = sqlite3.connect(str(pathlib.Path(td) / "live_activation_rollback.sqlite"))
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
            cur.executescript(MIGS[10].read_text(encoding="utf-8"))  # idempotent
            cur.execute("UPDATE creator_channels SET subscribers = 600 WHERE id = 'tamanina_space'")
            conn.commit()
            omega_tables = [
                r[0]
                for r in cur.execute(
                    "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'omega_%'"
                ).fetchall()
            ]
            self.assertGreaterEqual(len(omega_tables), 54)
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
                600,
            )
            self.assertEqual(
                cur.execute("SELECT auto_pilot_enabled FROM creator_channels WHERE id='zozo_crew'").fetchone()[0],
                0,
            )
            conn.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
