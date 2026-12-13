from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "studio"))
from arena_wasm import run_utility


class Utilities(unittest.TestCase):
    def test_execution_reuse_and_isolation(self):
        with tempfile.TemporaryDirectory() as directory:
            source = '(module (func (export "run") (param i32) (result i32) local.get 0 i32.const 2 i32.mul))'
            first = run_utility({"wat":source,"args":[3]},directory)
            self.assertEqual(first["value"],6)
            self.assertEqual(run_utility({"sha256":first["sha256"],"args":[8]},directory)["value"],16)
            for wat in ['(module (import "env" "f" (func)))',
                        '(module (func (export "run") (loop br 0)))',
                        '(module (memory 300) (func (export "run")))']:
                self.assertFalse(run_utility({"wat":wat},directory)["ok"])
            self.assertEqual(len(list(Path(directory).rglob("*.wat"))),1)


if __name__ == "__main__":
    unittest.main()
