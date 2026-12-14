#!/usr/bin/env python3
"""
P2Media OMEGA 11 — Independent Statistical & Confirmatory Eligibility Auditor
=============================================================================
Distinguishes strictly between:
  - n_total_pairs      (number of matched unseen cases present in BOTH arms)
  - n_discordant_pairs (wins_treat + wins_base; min_confirmatory_discordant_pairs = 8)

Computes for every planned paired contrast:
  - Exact two-sided McNemar / binomial sign-test p-value
  - Holm-Bonferroni family-wise error adjusted p-value across contrasts in each suite
  - Paired proportion difference (delta_pp) and paired 95% confidence interval
    (Newcombe Method 10 hybrid Wilson score interval)
  - Discordant odds ratio & Cohen's g (effect size on discordant pairs)
  - Ceiling-effect headroom diagnostic (ceiling_headroom_pp, max_achievable_positive_discordant)
  - Strict confirmatory verdict: CONFIRMATORY_PASS / CONFIRMATORY_FAIL_NEGATIVE_TRANSFER / INCONCLUSIVE_*
"""
from __future__ import annotations

import json
import math
import subprocess
import sys
from typing import Any


def exact_mcnemar_two_sided_p(wins_treat: int, wins_base: int) -> float | None:
    n = wins_treat + wins_base
    if n <= 0:
        return None
    k = min(wins_treat, wins_base)
    tail = sum(math.comb(n, i) for i in range(0, k + 1)) * (0.5 ** n)
    return round(min(1.0, 2.0 * tail), 6)


def wilson_bounds(k: int, n: int, z: float = 1.959963984540054) -> tuple[float, float]:
    if n <= 0:
        return (0.0, 1.0)
    p = k / n
    denom = 1.0 + z * z / n
    center = (p + z * z / (2.0 * n)) / denom
    half = (z * math.sqrt((p * (1.0 - p) + z * z / (4.0 * n)) / n)) / denom
    return (max(0.0, center - half), min(1.0, center + half))


def paired_delta_ci95_newcombe(both_pass: int, treat_only: int, base_only: int, both_fail: int) -> tuple[float, float]:
    """Newcombe Method 10 hybrid Wilson score 95% CI for paired binary proportions (in percentage points)."""
    n = both_pass + treat_only + base_only + both_fail
    if n <= 0:
        return (0.0, 0.0)
    p1 = (both_pass + treat_only) / n
    p2 = (both_pass + base_only) / n
    l1, u1 = wilson_bounds(both_pass + treat_only, n)
    l2, u2 = wilson_bounds(both_pass + base_only, n)
    num = both_pass * both_fail - treat_only * base_only
    den = math.sqrt(max(0, (both_pass + treat_only) * (base_only + both_fail) * (both_pass + base_only) * (treat_only + both_fail)))
    phi = max(-1.0, min(1.0, num / den)) if den > 0 else 0.0
    dl = math.sqrt(max(0.0, (p1 - l1) ** 2 - 2.0 * phi * (p1 - l1) * (u2 - p2) + (u2 - p2) ** 2))
    du = math.sqrt(max(0.0, (u1 - p1) ** 2 - 2.0 * phi * (u1 - p1) * (p2 - l2) + (p2 - l2) ** 2))
    low = max(-1.0, (p1 - p2) - dl)
    high = min(1.0, (p1 - p2) + du)
    return (round(100.0 * low, 2), round(100.0 * high, 2))


def holm_bonferroni(p_values: dict[str, float | None], *, total_family_size: int | None = None) -> dict[str, float | None]:
    valid = [(k, v) for k, v in p_values.items() if v is not None]
    # Preserve full planned family size (never shrink m merely because one contrast had p=None)
    m = max(len(valid), int(total_family_size) if total_family_size is not None else len(p_values))
    if not valid or m == 0:
        return {k: None for k in p_values}
    valid.sort(key=lambda kv: kv[1])
    adjusted: dict[str, float | None] = {k: None for k in p_values}
    running_max = 0.0
    for rank, (k, p) in enumerate(valid):
        adj = min(1.0, (m - rank) * p)
        running_max = max(running_max, adj)
        adjusted[k] = round(running_max, 6)
    return adjusted


def audit_paired_contrasts(
    rows: list[dict[str, Any]],
    contrasts: list[tuple[str, str]],
    *,
    min_discordant: int = 8,
    alpha: float = 0.05,
    expected_case_indices: list[int] | set[int] | None = None,
    allowed_arms: list[str] | set[str] | None = None,
) -> dict[str, Any]:
    allowed_arm_set = set(allowed_arms) if allowed_arms is not None else None
    if allowed_arm_set is not None:
        for treat, base in contrasts:
            if treat not in allowed_arm_set or base not in allowed_arm_set:
                raise ValueError(f"UNKNOWN_CONTRAST_ARM:treat={treat!r}:base={base!r}:allowed={sorted(allowed_arm_set)}")
    expected_set = set(expected_case_indices) if expected_case_indices is not None else None

    by_case_arm: dict[tuple[int, str], bool] = {}
    case_sha_by_idx: dict[int, str] = {}
    idx_by_case_sha: dict[str, int] = {}
    seen_receipts: set[str] = set()
    for r in rows:
        if not isinstance(r, dict):
            raise ValueError("MALFORMED_OBSERVATION_ROW")
        ci = r.get("case_index")
        arm = r.get("arm")
        if type(ci) is not int or ci < 0 or not isinstance(arm, str) or not arm.strip():
            raise ValueError(f"MALFORMED_OBSERVATION_ROW:case_index={ci!r}:arm={arm!r}")
        if allowed_arm_set is not None and arm not in allowed_arm_set:
            raise ValueError(f"UNREGISTERED_ARM_NAME:case={ci}:arm={arm!r}")
        if expected_set is not None and ci not in expected_set:
            raise ValueError(f"UNREGISTERED_CASE_INDICES:[{ci}]")
        has_top = "passed" in r
        sc = r.get("score")
        has_score = isinstance(sc, dict) and "passed" in sc
        if not has_top and not has_score:
            raise ValueError(f"MISSING_SCORE_PASSED:case={ci}:arm={arm}")
        if has_top and type(r["passed"]) is not bool:
            raise ValueError(f"INVALID_SCORE_TYPE:case={ci}:arm={arm}:type={type(r['passed']).__name__}")
        if has_score and type(sc["passed"]) is not bool:
            raise ValueError(f"INVALID_SCORE_TYPE:case={ci}:arm={arm}:type={type(sc['passed']).__name__}")
        if has_top and has_score and r["passed"] is not sc["passed"]:
            raise ValueError(f"CONFLICTING_PASSED_FIELDS:case={ci}:arm={arm}")
        passed = sc["passed"] if has_score else r["passed"]
        key_ca = (ci, arm)
        if key_ca in by_case_arm:
            raise ValueError(f"DUPLICATE_CASE_ARM_OBSERVATION:case={ci}:arm={arm}")
        by_case_arm[key_ca] = passed
        c_sha = r.get("case_sha256")
        if c_sha is not None:
            if not isinstance(c_sha, str) or len(c_sha.strip()) != 64:
                raise ValueError(f"MALFORMED_CASE_SHA256:case={ci}:arm={arm}")
            prev_sha = case_sha_by_idx.get(ci)
            if prev_sha is not None and prev_sha != c_sha:
                raise ValueError(f"CASE_SHA256_MISMATCH_WITHIN_CASE_INDEX:case={ci}")
            prev_idx = idx_by_case_sha.get(c_sha)
            if prev_idx is not None and prev_idx != ci:
                raise ValueError(f"DUPLICATE_CASE_PROMPT_ACROSS_INDICES:{prev_idx}:{ci}")
            case_sha_by_idx[ci] = c_sha
            idx_by_case_sha[c_sha] = ci
        row_receipts = r.get("receipts")
        if row_receipts is not None:
            if not isinstance(row_receipts, list):
                raise ValueError(f"MALFORMED_RECEIPTS:case={ci}:arm={arm}")
            for rc in row_receipts:
                if not isinstance(rc, str) or not rc.strip():
                    raise ValueError(f"MALFORMED_RECEIPT_VALUE:case={ci}:arm={arm}")
                if rc in seen_receipts:
                    raise ValueError(f"DUPLICATE_PROVIDER_RECEIPT_ACROSS_ROWS:{rc}")
                seen_receipts.add(rc)

    raw_results: dict[str, dict[str, Any]] = {}
    raw_p: dict[str, float | None] = {}
    for treat, base in contrasts:
        key = f"{treat}_vs_{base}"
        # Intersection ONLY: never fabricate False for unpaired / missing cases!
        treat_cases = {ci for (ci, a) in by_case_arm if a == treat}
        base_cases = {ci for (ci, a) in by_case_arm if a == base}
        cases = sorted(treat_cases & base_cases)
        if expected_set is not None:
            unexpected = (treat_cases | base_cases) - expected_set
            if unexpected:
                raise ValueError(f"UNREGISTERED_CASE_INDICES:{sorted(unexpected)}")
            missing_pairs = len(expected_set - set(cases))
            expected_pairs = len(expected_set)
            sample_complete = missing_pairs == 0 and len(cases) == expected_pairs
        else:
            missing_pairs = len((treat_cases | base_cases) - set(cases))
            expected_pairs = len(treat_cases | base_cases)
            sample_complete = missing_pairs == 0 and len(cases) > 0
        both_pass = both_fail = treat_only = base_only = 0
        for c in cases:
            t = by_case_arm[(c, treat)]
            b = by_case_arm[(c, base)]
            if t and b:
                both_pass += 1
            elif t and not b:
                treat_only += 1
            elif b and not t:
                base_only += 1
            else:
                both_fail += 1
        n_total = len(cases)
        n_disc = treat_only + base_only
        t_pass = both_pass + treat_only
        b_pass = both_pass + base_only
        t_rate = round(100.0 * t_pass / n_total, 2) if n_total else 0.0
        b_rate = round(100.0 * b_pass / n_total, 2) if n_total else 0.0
        delta = round(t_rate - b_rate, 2)
        p_exact = exact_mcnemar_two_sided_p(treat_only, base_only)
        ci_low, ci_high = paired_delta_ci95_newcombe(both_pass, treat_only, base_only, both_fail)
        cohens_g = round((treat_only / n_disc) - 0.5, 4) if n_disc > 0 else None
        odds_ratio = round(treat_only / base_only, 4) if base_only > 0 else (float("inf") if treat_only > 0 else None)
        headroom_pp = round(100.0 - b_rate, 2)
        max_pos_disc = n_total - b_pass
        ceiling_compressed = max_pos_disc < min_discordant
        raw_p[key] = p_exact
        raw_results[key] = {
            "treatment": treat,
            "baseline": base,
            "n_pairs": n_total,
            "n_total_pairs": n_total,
            "expected_pairs": expected_pairs,
            "missing_pairs": missing_pairs,
            "sample_complete": sample_complete,
            "n_discordant_pairs": n_disc,
            "min_confirmatory_discordant_pairs": min_discordant,
            "confirmatory_discordant_eligible": n_disc >= min_discordant and sample_complete,
            "treatment_passed": t_pass,
            "baseline_passed": b_pass,
            "treatment_pass_rate_pct": t_rate,
            "baseline_pass_rate_pct": b_rate,
            "delta_pp": delta,
            "ci95_newcombe_pp": [ci_low, ci_high],
            "discordant_treat_wins": treat_only,
            "discordant_base_wins": base_only,
            "concordant_pass": both_pass,
            "concordant_fail": both_fail,
            "cohens_g": cohens_g,
            "discordant_odds_ratio": "INF" if odds_ratio == float("inf") else odds_ratio,
            "exact_mcnemar_p": p_exact,
            "statistically_significant_0_05": bool(p_exact is not None and p_exact < alpha and treat_only > base_only),
            "ceiling_headroom_pp": headroom_pp,
            "max_achievable_positive_discordant": max_pos_disc,
            "ceiling_compressed": ceiling_compressed,
        }

    adj_p = holm_bonferroni(raw_p, total_family_size=len(contrasts))
    for key, rec in raw_results.items():
        hp = adj_p[key]
        rec["holm_bonferroni_p"] = hp
        rec["holm_statistically_significant_0_05"] = bool(hp is not None and hp < alpha and rec["delta_pp"] > 0)
        if not rec["sample_complete"]:
            rec["verdict"] = "INCONCLUSIVE_INCOMPLETE_PREREGISTERED_SAMPLE"
            rec["inadequacy_cause"] = f"MISSING_PAIRED_CASES (present={rec['n_total_pairs']}/{rec['expected_pairs']}, missing={rec['missing_pairs']})"
        elif not rec["confirmatory_discordant_eligible"]:
            rec["verdict"] = "INCONCLUSIVE_INSUFFICIENT_DISCORDANT_PAIRS"
            if rec["ceiling_compressed"]:
                rec["inadequacy_cause"] = (
                    f"CEILING_EFFECT_AND_LOW_DISCORDANCE (n_disc={rec['n_discordant_pairs']}<{min_discordant}, "
                    f"baseline={rec['baseline_pass_rate_pct']}%, max_pos_disc={rec['max_achievable_positive_discordant']})"
                )
            else:
                rec["inadequacy_cause"] = (
                    f"INSUFFICIENT_DISCORDANT_PAIRS (n_disc={rec['n_discordant_pairs']}<{min_discordant}, "
                    f"n_total={rec['n_total_pairs']})"
                )
        elif hp is not None and hp < alpha and rec["delta_pp"] > 0:
            rec["verdict"] = "CONFIRMATORY_PASS"
        elif hp is not None and hp < alpha and rec["delta_pp"] < 0:
            rec["verdict"] = "CONFIRMATORY_FAIL_NEGATIVE_TRANSFER"
        else:
            rec["verdict"] = "INCONCLUSIVE_NOT_SIGNIFICANT_AFTER_HOLM"
    return raw_results


if __name__ == "__main__":
    def q(sql: str):
        out = subprocess.check_output(
            ["wrangler", "d1", "execute", "p2media-rebirth-preview", "--remote", "--json", "--command", sql],
            text=True,
        )
        return json.loads(out)[0]["results"]

    if len(sys.argv) > 1:
        audit_id = sys.argv[1]
        data = json.loads(q(f"SELECT detail_json FROM omega_audit_log WHERE id='{audit_id}';")[0]["detail_json"])
        rows = data.get("rows") or []
        arms = list(dict.fromkeys(r["arm"] for r in rows if r.get("arm")))
        contrasts = [(a, arms[0]) for a in arms[1:]] if len(arms) >= 2 else []
        exp_n = data.get("expected_cells")
        exp_cases = list(range(exp_n // len(arms))) if (exp_n and arms and exp_n % len(arms) == 0) else None
        print(json.dumps(audit_paired_contrasts(rows, contrasts, expected_case_indices=exp_cases, allowed_arms=arms or None), indent=2, ensure_ascii=False))
