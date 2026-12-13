"""Experimental, import-free WebAssembly utilities. Never a production registry."""
import hashlib
import json
import subprocess
import sys
import time
from pathlib import Path


def run_utility(params, directory):
    source = params.get("wat")
    digest = params.get("sha256")
    root = Path(directory) / "experimental_wasm"
    if source is None:
        if not isinstance(digest, str) or len(digest) != 64 or any(c not in "0123456789abcdef" for c in digest):
            return {"ok": False, "error": "INVALID_DIGEST"}
        try:
            source = (root / (digest + ".wat")).read_text()
        except OSError:
            return {"ok": False, "error": "UNKNOWN_UTILITY"}
    if not isinstance(source, str) or len(source.encode()) > 32768:
        return {"ok": False, "error": "INVALID_SOURCE"}
    actual = hashlib.sha256(source.encode()).hexdigest()
    if digest is not None and digest != actual:
        return {"ok": False, "error": "DIGEST_MISMATCH"}
    args = params.get("args", [])
    if not isinstance(args, list) or len(args) > 128 or not all(type(x) in (int, float) for x in args):
        return {"ok": False, "error": "NUMERIC_ARGUMENTS_REQUIRED"}
    try:
        child = subprocess.run([sys.executable, "-I", str(Path(__file__).resolve())],
                               input=json.dumps([source, args], allow_nan=False), text=True,
                               capture_output=True, env={}, timeout=8, check=True)
        result = json.loads(child.stdout)
    except (ValueError, subprocess.SubprocessError, OSError):
        return {"ok": False, "error": "UTILITY_EXECUTION_FAILED"}
    if result.get("ok"):
        root.mkdir(exist_ok=True, parents=True)
        (root / (actual + ".wat")).write_text(source)
        result.update(sha256=actual, status="ARENA_EXPERIMENT_ONLY")
    return result


def execute(source, args):
    import wasmtime as wasm
    config = wasm.Config()
    config.consume_fuel = True
    config.wasm_threads = False
    engine = wasm.Engine(config)
    module = wasm.Module(engine, wasm.wat2wasm(source))
    if module.imports:
        return {"ok": False, "error": "IMPORTS_DISABLED"}
    store = wasm.Store(engine)
    store.set_limits(memory_size=16 * 1024**2, table_elements=4096, instances=1, memories=1)
    store.set_fuel(5_000_000)
    start = time.monotonic_ns()
    fn = wasm.Instance(store, module, []).exports(store)["run"]
    if any(str(t) not in ("i32", "i64", "f32", "f64") for t in fn.type(store).results):
        return {"ok": False, "error": "NUMERIC_RESULTS_REQUIRED"}
    value = fn(store, *args)
    return {"ok": True, "value": value, "elapsed_ns": time.monotonic_ns() - start,
            "fuel_used": 5_000_000 - store.get_fuel()}


if __name__ == "__main__":
    print(json.dumps(execute(*json.load(sys.stdin)), allow_nan=False))
