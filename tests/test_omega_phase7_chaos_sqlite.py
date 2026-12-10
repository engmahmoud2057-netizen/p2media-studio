#!/usr/bin/env python3
"""
P2Media OMEGA Phase 7 — Real SQLite3 Chaos Test:
Migration Interruption, Partial Write Atomic Rollback, and DB Page-Count Quota Exhaustion (SQLITE_FULL).
"""
import pathlib
import sqlite3
import tempfile
import unittest

MIG_DIR = pathlib.Path(__file__).resolve().parent.parent / "migrations"
MIGS = sorted(MIG_DIR.glob("001[0-5]_omega_*.sql"))


class TestOmegaPhase7SqliteChaos(unittest.TestCase):
    def test_migration_interruption_rolls_back_cleanly_and_resumes_idempotently(self):
        with tempfile.TemporaryDirectory() as td:
            conn = sqlite3.connect(str(pathlib.Path(td) / "chaos_mig.sqlite"))
            conn.isolation_level = None
            cur = conn.cursor()
            cur.executescript(
                """
                CREATE TABLE creator_channels (id TEXT PRIMARY KEY, name TEXT, auto_pilot_enabled INTEGER, subscribers INTEGER);
                INSERT INTO creator_channels VALUES ('tamanina_space', 'مساحة طمأنينة', 1, 41);
                """
            )
            # Simulate mid-migration crash inside explicit transaction
            cur.execute("BEGIN")
            cur.execute("CREATE TABLE omega_partial_crash (id TEXT PRIMARY KEY)")
            cur.execute("ROLLBACK")
            self.assertEqual(
                cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='omega_partial_crash'").fetchall(),
                [],
            )
            # Re-run all 6 OMEGA migrations idempotently after crash recovery
            for m in MIGS:
                cur.executescript(m.read_text(encoding="utf-8"))
            self.assertEqual(
                cur.execute("SELECT subscribers FROM creator_channels WHERE id='tamanina_space'").fetchone()[0],
                41,
            )
            conn.close()

    def test_db_quota_exhaustion_preserves_existing_production_rows(self):
        with tempfile.TemporaryDirectory() as td:
            conn = sqlite3.connect(str(pathlib.Path(td) / "chaos_full.sqlite"))
            cur = conn.cursor()
            cur.execute("CREATE TABLE creator_channels (id TEXT PRIMARY KEY, subscribers INTEGER)")
            cur.execute("INSERT INTO creator_channels VALUES ('tamanina_space', 41)")
            cur.execute("CREATE TABLE omega_blob (id INTEGER PRIMARY KEY, payload TEXT)")
            conn.commit()
            # Force tiny max_page_count so write triggers real SQLite OperationalError (database or disk is full)
            cur.execute("PRAGMA max_page_count = 10")
            with self.assertRaises(sqlite3.OperationalError):
                for i in range(500):
                    cur.execute("INSERT INTO omega_blob VALUES (?, ?)", (i, "X" * 2048))
                conn.commit()
            conn.rollback()
            self.assertEqual(
                cur.execute("SELECT subscribers FROM creator_channels WHERE id='tamanina_space'").fetchone()[0],
                41,
            )
            conn.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
