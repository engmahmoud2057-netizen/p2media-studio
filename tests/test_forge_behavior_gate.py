import unittest
from forge.directors import auto_builder_agent as builder, epic_decomposer as review


class TestBehaviorGate(unittest.TestCase):
    def check(self, path, content):
        return review.run_independent_code_review(
            {"id":"FRG-PRP-TEST", "proposer_employee_id":"AGT-11"},
            [{"path":path, "content":content}], {"passed":True}, {"ok":True})

    def test_generic_success_cannot_pass_real_contract(self):
        for name in ("shorts_retention_curve_extractor", "shorts_stayed_to_watch_analyzer"):
            path = "forge/data_tools/" + name + ".mjs"
            real = (builder.REPO_ROOT / path).read_text()
            self.assertTrue(self.check(path, real)["ok"])
            fake = real.replace("async function executeForgeCapability", "async function unused")
            fake += "\nexport function executeForgeCapability(){ return {ok:true,cost_usd:0}; }"
            self.assertIn("BEHAVIOR_NOT_PROVEN:" + path, self.check(path, fake)["findings"])

    def test_no_implicit_success_or_unrelated_fallback(self):
        path = "forge/data_tools/unknown.mjs"
        result = self.check(path, "export function compute(x){return x;}")
        self.assertIn("INDEPENDENT_CONTRACT_MISSING:" + path, result["findings"])
        with self.assertRaisesRegex(ValueError, "NO_VERIFIED_IMPLEMENTATION"):
            builder._build_deterministic_milestone_files({"title_ar":"stale_lock"}, {},
                {"scope_files":[path], "test_files":["tests/omega12_forge_x.test.mjs"]})
