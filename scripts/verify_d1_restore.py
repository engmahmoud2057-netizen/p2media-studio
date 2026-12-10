#!/usr/bin/env python3
"""Restore an approved SQL export in RAM. Never reads a binding or calls Cloudflare."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import sys

REQUIRED_TRIGGERS = {
    "omega_p0_block_conversational_telegram_tasks",
    "omega_p0_block_telegram_template_tasks",
}
REQUIRED_TABLES = {"creator_channels", "creator_episodes", "omega_tasks", "omega_control_state"}
MAX_BYTES = 512 * 1024 * 1024


def require(rule, code):
    if not rule:
        raise ValueError(code)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def verify_restore(data, expected, manifest_sha256):
    require(isinstance(expected, dict), "INVALID_MANIFEST")
    require(digest(data) == expected.get("export_sha256"), "EXPORT_CHECKSUM_MISMATCH")
    counts = expected.get("table_counts")
    triggers = expected.get("guard_sql_sha256")
    require(isinstance(counts, dict) and REQUIRED_TABLES <= counts.keys()
            and all(isinstance(k, str) and re.fullmatch(r"[A-Za-z0-9_]+", k)
                    and type(n) is int and n >= 0 for k, n in counts.items()), "INCOMPLETE_TABLE_INVENTORY")
    require(isinstance(triggers, dict) and REQUIRED_TRIGGERS <= triggers.keys(), "INCOMPLETE_GUARD_INVENTORY")
    with sqlite3.connect(":memory:") as db:
        def authorize(op, arg1, arg2, *_):
            denied = {sqlite3.SQLITE_ATTACH, sqlite3.SQLITE_DETACH, sqlite3.SQLITE_CREATE_VTABLE,
                      sqlite3.SQLITE_DROP_VTABLE}
            if op in denied or (op == sqlite3.SQLITE_FUNCTION and (arg2 or "").lower() in
                                {"load_extension", "writefile", "readfile", "fts3_tokenizer"}):
                return sqlite3.SQLITE_DENY
            if op == sqlite3.SQLITE_PRAGMA and (
                    (arg1 or "").lower(), (arg2 or "").lower()) not in {
                    ("foreign_keys", "off"), ("foreign_keys", "on"),
                    ("defer_foreign_keys", "true"), ("defer_foreign_keys", "on"),
                    ("defer_foreign_keys", "1"), ("defer_foreign_keys", "0")}:
                return sqlite3.SQLITE_DENY
            return sqlite3.SQLITE_OK

        if hasattr(db, "enable_load_extension"):
            db.enable_load_extension(False)
        else:
            require(any(row[0] == "OMIT_LOAD_EXTENSION" for row in db.execute("PRAGMA compile_options")),
                    "SQLITE_EXTENSION_POLICY_UNAVAILABLE")
        db.execute("PRAGMA temp_store=MEMORY")
        db.set_authorizer(authorize)
        db.executescript(data.decode("utf-8"))
        # Replace the dump authorizer before the fixed, trusted validation queries.
        # Some Python/SQLite builds keep denying statements after setting None.
        db.set_authorizer(lambda *_: sqlite3.SQLITE_OK)
        require(db.execute("PRAGMA integrity_check").fetchall() == [("ok",)], "SQLITE_INTEGRITY_FAILED")
        require(db.execute("PRAGMA foreign_key_check").fetchone() is None, "FOREIGN_KEY_CHECK_FAILED")
        names = {r[0] for r in db.execute("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT GLOB 'sqlite_*'")}
        require(names == counts.keys(), "TABLE_INVENTORY_MISMATCH")
        for table, count in counts.items():
            require(db.execute(f'SELECT COUNT(*) FROM "{table}"').fetchone()[0] == count, "RESTORED_ROW_COUNT_MISMATCH")
        installed = dict(db.execute("SELECT name, sql FROM sqlite_schema WHERE type='trigger' AND tbl_name='omega_tasks'"))
        for name in REQUIRED_TRIGGERS:
            require(installed.get(name) is not None and digest(installed[name].encode("utf-8")) == triggers[name],
                    "GUARD_DEFINITION_MISMATCH")
        require(db.execute("SELECT auto_pilot_enabled FROM creator_channels WHERE id='zozo_crew'").fetchall() == [(0,)],
                "ZOZO_NOT_PAUSED_IN_EXPORT")
    return {"status": "ISOLATED_SQLITE_RESTORE_VERIFIED", "table_inventory_matches": True,
            "d1_cloud_restore_verified": False, "production_modified": False,
            "export_sha256": expected["export_sha256"], "manifest_sha256": manifest_sha256}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dump", type=Path, required=True)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--trusted-manifest-sha256", required=True)
    args = parser.parse_args()
    try:
        with args.dump.open("rb") as stream:
            st = os.fstat(stream.fileno())
            require(st.st_mode & 0o077 == 0, "DUMP_MUST_BE_OWNER_ONLY")
            require(0 < st.st_size <= MAX_BYTES, "INVALID_DUMP_SIZE")
            data = stream.read(MAX_BYTES + 1)
        require(0 < len(data) <= MAX_BYTES, "INVALID_DUMP_SIZE")
        with args.manifest.open("rb") as stream:
            manifest_bytes = stream.read(1024 * 1024 + 1)
        require(len(manifest_bytes) <= 1024 * 1024, "INVALID_MANIFEST_SIZE")
        actual = digest(manifest_bytes)
        require(actual == args.trusted_manifest_sha256, "MANIFEST_CHECKSUM_MISMATCH")
        print(json.dumps(verify_restore(data, json.loads(manifest_bytes), actual)))
    except ValueError as error:
        # Do not echo arbitrary exception text or restored records.
        code = str(error)
        print(json.dumps({"status": "RESTORE_NOT_VERIFIED", "code": code if re.fullmatch(r"[A-Z_]+", code) else "MANIFEST_OR_ENCODING_INVALID"}))
        return 1
    except (OSError, sqlite3.Error):
        print(json.dumps({"status": "RESTORE_NOT_VERIFIED", "code": "DUMP_UNAVAILABLE_OR_SQLITE_RESTORE_FAILED"}))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
