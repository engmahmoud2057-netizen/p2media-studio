import importlib.util
from pathlib import Path
import sqlite3
import unittest

loader = importlib.util.spec_from_file_location("restore", Path(__file__).resolve().parents[1] / "scripts" / "verify_d1_restore.py")
restore = importlib.util.module_from_spec(loader)
loader.loader.exec_module(restore)

DUMP = """PRAGMA defer_foreign_keys=TRUE;
CREATE TABLE creator_channels(id TEXT PRIMARY KEY, auto_pilot_enabled INTEGER);
INSERT INTO creator_channels VALUES ('zozo_crew', 0);
CREATE TABLE creator_episodes(id TEXT);
CREATE TABLE omega_tasks(id TEXT);
CREATE TABLE omega_control_state(id TEXT);
""" + "\n".join(f"CREATE TRIGGER {k} BEFORE INSERT ON omega_tasks BEGIN SELECT RAISE(ABORT, 'offline fixture'); END;" for k in sorted(restore.REQUIRED_TRIGGERS))


def evidence(dump):
    return {"export_sha256": restore.digest(dump.encode()),
            "table_counts": {"creator_channels": 1, "creator_episodes": 0, "omega_tasks": 0, "omega_control_state": 0},
            "guard_sql_sha256": {k: restore.digest(f"CREATE TRIGGER {k} BEFORE INSERT ON omega_tasks BEGIN SELECT RAISE(ABORT, 'offline fixture'); END".encode())
                                 for k in restore.REQUIRED_TRIGGERS}}


class RestoreVerifierTests(unittest.TestCase):
    def test_round_trip(self):
        result = restore.verify_restore(DUMP.encode(), evidence(DUMP), "fixture")
        self.assertFalse(result["production_modified"])
        self.assertFalse(result["d1_cloud_restore_verified"])
        self.assertTrue(result["table_inventory_matches"])

    def test_schema_only_and_mismatching_guards_fail(self):
        for dump, error in [(DUMP.replace("INSERT INTO creator_channels VALUES ('zozo_crew', 0);", ""), "ROW_COUNT"),
                            (DUMP.replace("offline fixture", "different"), "GUARD_DEFINITION"),
                            (DUMP.replace("'zozo_crew', 0", "'zozo_crew', 1"), "ZOZO_NOT_PAUSED")]:
            with self.assertRaisesRegex(ValueError, error):
                restore.verify_restore(dump.encode(), evidence(dump), "fixture")

    def test_checksum_and_external_attach_fail(self):
        with self.assertRaisesRegex(ValueError, "CHECKSUM"):
            restore.verify_restore(b"SELECT 1;", evidence(DUMP), "fixture")
        dump = DUMP + "ATTACH DATABASE ':memory:' AS unexpected;"
        with self.assertRaises(sqlite3.DatabaseError):
            restore.verify_restore(dump.encode(), evidence(dump), "fixture")


if __name__ == "__main__":
    unittest.main()
