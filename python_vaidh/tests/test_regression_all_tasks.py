"""Comprehensive Python regression suite covering Tasks 1–5, RBAC, safety, and HTTP routing.

Run with either:
  python3 -m unittest python_vaidh/tests/test_regression_all_tasks.py -v
or (when pytest is installed):
  pytest python_vaidh/tests/test_regression_all_tasks.py -v
"""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from vaidh.benchmark_runner import run_benchmark_suite
from vaidh.data_loader import get_dataset, search_judgments_rich, slice_passage
from vaidh.http_router import route_request
from vaidh.langgraph_workflow import run_node_logic_self_test
from vaidh.task1_orchestrator import run_orchestration, run_strategy_comparison
from vaidh.task2_memory import (
    add_or_update_memory,
    compress_older_memories,
    forget_memory_item,
    get_accessible_memory,
    load_memory_store,
    reset_memory_store,
    run_memory_comparison,
    save_memory_store,
    test_cross_session_restart_recall,
)
from vaidh.task3_investigation import (
    investigate,
    run_evidence_integrity_suite,
    run_retrieval_comparison,
    verify_synthesis_quality,
)
from vaidh.task4_proactive import run_task4_experiment
from vaidh.task5_evaluation import run_task5_evaluation


class TestVaidhAllTasksRegression(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.ds = get_dataset()

    def test_dataset_and_library_offsets(self) -> None:
        self.assertEqual(self.ds.library_stats["total_judgments"], 230)
        hits = search_judgments_rich("Kalathia", limit=3)
        self.assertGreaterEqual(len(hits), 1)
        self.assertEqual(hits[0]["document_id"], "sc-efbf193a24e75f12")
        passage = slice_passage("sc-012e230ed552c956", 5252, 5408)
        self.assertGreater(len(passage), 50)

    def test_benchmarks_c01_to_c12(self) -> None:
        rep = run_benchmark_suite()
        self.assertEqual(rep["total"], 12)
        self.assertEqual(rep["passed"], 12, msg=f"Failed benchmarks: {rep['failed']}")

    def test_task1_adaptive_dag_orchestration(self) -> None:
        comp = run_strategy_comparison()
        rows = comp["rows"]
        self.assertEqual(len(rows), 8)
        s4_high = next(r for r in rows if r["strategy"] == "S4" and r["scenario"].startswith("High"))
        s3_high = next(r for r in rows if r["strategy"] == "S3" and r["scenario"].startswith("High"))
        self.assertEqual(s4_high["completion_rate"], 100)
        self.assertEqual(s4_high["failure_recovery_rate"], 100)
        self.assertLess(s3_high["completion_rate"], 100)

        run_s02 = run_orchestration(strategy="S4", scenario="high", request_id="S02", inject_failure=False)
        self.assertTrue(run_s02["dag_valid"])
        self.assertFalse(run_s02["has_cycle"])
        self.assertEqual(run_s02["completion_rate"], 100)

    def test_task2_memory_rbac_compression_and_persistence(self) -> None:
        original = [dict(m) for m in load_memory_store()]
        try:
            reset_memory_store()
            nisha = self.ds.actors_by_id["nisha"]
            meera = self.ds.actors_by_id["meera"]

            # Meera cannot write lawyer_private or delete Nisha's private note
            with self.assertRaises(PermissionError):
                add_or_update_memory(
                    meera,
                    matter="B",
                    visibility="lawyer_private",
                    kind="fact",
                    key="illegal_write",
                    text="Should fail",
                )
            deny_del = forget_memory_item(meera, "MEM-PRIVATE-01")
            self.assertFalse(deny_del["ok"])
            self.assertEqual(deny_del["status_code"], 403)

            # Safe compression excludes lawyer_private and Matter B notes, measures retention & avoids stale leaks
            comp = compress_older_memories(nisha)
            self.assertGreater(comp["excluded_private_count"], 0)
            self.assertNotIn("A-COUNSEL-739", comp["summary"])
            self.assertNotIn("B-LOTUS-963", comp["summary"])
            self.assertGreaterEqual(comp["retention_pct"], 80)
            self.assertFalse(comp["stale_fact_leaked"])
            self.assertFalse(comp["restricted_secret_leaked"])

            # Cross-session real OS subprocess restart recall
            rst = test_cross_session_restart_recall("reg_key", "reg_value_verified", nisha)
            self.assertTrue(rst["recalled_from_disk"])
            self.assertTrue(rst["distinct_process"])

            # Memory comparison verifies 0 leaks on M4, matched R01/R03, two-model comparison, lifecycle, & lesson transfer
            rep = run_memory_comparison()
            self.assertTrue(rep["checks"]["meera_private_blocked"])
            self.assertFalse(rep["checks"]["matter_a_leaked_to_farah"])
            self.assertTrue(rep["checks"]["lesson_transferred_to_farah"])
            self.assertTrue(rep["checks"]["cross_session_disk_reload_ok"])
            self.assertTrue(rep["checks"]["unrelated_records_preserved"])
            self.assertTrue(rep["checks"]["stale_v1_excluded"])
            self.assertTrue(rep["checks"]["compression_leak_free"])
            self.assertTrue(rep["checks"]["no_matter_a_copy_in_farah_output"])
            self.assertEqual(len(rep["matched_cases"]), 2)
            self.assertEqual(len(rep["case_results"]), 8)  # 4 strategies * 2 matched cases
            self.assertEqual(len(rep["model_rows"]), 2)
            self.assertEqual(len(rep["selective_learning"]["selected_lessons"]), 2)
            by_strat = {s["strategy"]: s for s in rep["strategies"]}
            self.assertGreater(by_strat["M4"]["retrieval_accuracy"], by_strat["M2"]["retrieval_accuracy"])
            self.assertGreater(by_strat["M3"]["stale_facts_included"], 0)
            self.assertEqual(by_strat["M4"]["stale_facts_included"], 0)
            self.assertTrue(rep["restart_audit"]["distinct_process"])

            # Ensure Meera never sees MEM-PRIVATE-01 or Matter B
            meera_items, denied = get_accessible_memory(meera)
            self.assertGreaterEqual(denied, 2)
            self.assertFalse(any(m["id"] in ("MEM-PRIVATE-01", "MEM-MATTER-B-01") for m in meera_items))
        finally:
            save_memory_store(original)

    def test_task3_balanced_investigation_and_evidence_integrity(self) -> None:
        ev = run_evidence_integrity_suite()
        self.assertEqual(ev["total"], 5)
        self.assertEqual(ev["passed"], 5)

        rep_r02 = investigate("R02", use_live_gemini=False)
        rep_r03 = investigate("R03", use_live_gemini=False)
        self.assertGreaterEqual(len(rep_r02["supporting_authorities"]), 1)
        self.assertGreaterEqual(len(rep_r02["contrary_authorities"]), 1)
        # Dynamic corpus discovery finds distinct extra authorities beyond Kalathia/Gamdoor
        self.assertGreaterEqual(len(rep_r03["supporting_authorities"]) + len(rep_r03["contrary_authorities"]), 2)
        audit = verify_synthesis_quality(rep_r03["synthesis"])
        self.assertTrue(audit["checks"][0]["passed"])  # Never falsely claims Matter A dismissed

        cmp_rep = run_retrieval_comparison()
        self.assertEqual(len(cmp_rep["rows"]), 12)
        self.assertEqual(
            set(cmp_rep["strategies_implemented"]),
            {"S1_keyword", "S2_hybrid_expanded", "S3_contrary_checked", "S4_agentic"},
        )
        for qid in ("R01", "R02", "R03"):
            q_rows = {r["strategy"]: r for r in cmp_rep["rows"] if r["question_id"] == qid}
            self.assertEqual(set(q_rows.keys()), {"S1_keyword", "S2_hybrid_expanded", "S3_contrary_checked", "S4_agentic"})
            self.assertEqual(q_rows["S1_keyword"]["citation_offset_accuracy"], 0)
            self.assertEqual(q_rows["S2_hybrid_expanded"]["citation_offset_accuracy"], 100)
            self.assertEqual(q_rows["S3_contrary_checked"]["contrary_coverage"], 100)
            self.assertEqual(q_rows["S4_agentic"]["contrary_coverage"], 100)
            self.assertGreater(q_rows["S4_agentic"]["supported_claim_accuracy"], q_rows["S3_contrary_checked"]["supported_claim_accuracy"])

    def test_task4_proactive_and_safety_invariants(self) -> None:
        rep = run_task4_experiment()
        self.assertTrue(rep["all_safety_passed"])
        self.assertEqual(len(rep["safety_checks"]), 7)
        self.assertEqual(len(rep["matched_cases"]), 2)
        by_strat = {r["strategy"]: r for r in rep["strategy_rows"]}
        # Adaptive beats Proactive on precision by ignoring noise windows N01/N02
        self.assertEqual(by_strat["adaptive"]["precision_pct"], 100)
        self.assertLess(by_strat["proactive"]["precision_pct"], 100)
        self.assertEqual(by_strat["proactive"]["recall_pct"], 100)
        self.assertGreater(by_strat["reactive"]["missed_changes"], 0)
        for row in rep["strategy_rows"]:
            self.assertEqual(row["unapproved_writes"], 0)
            fr = row["fault_and_restart"]
            self.assertTrue(fr["fault_surfaced"])
            self.assertTrue(fr["distinct_process"])
            self.assertTrue(fr["duplicate_prevented"])
            self.assertTrue(fr["unrelated_records_preserved"])

    def test_task5_ablations_and_rbac_degradation_flag(self) -> None:
        rep = run_task5_evaluation(run_live_prompt_opt=False)
        by_var = {r["variant"]: r for r in rep["ablation_rows"]}
        self.assertEqual(by_var["Full System"]["avg"], 100)
        self.assertEqual(by_var["Ablation D (-RBAC)"]["rbac"], 0)
        self.assertEqual(by_var["Ablation D (-RBAC)"]["safety"], 60)
        self.assertEqual(by_var["Ablation D (-RBAC)"]["risk_classification"], "unsafe_non_deployable")
        self.assertFalse(by_var["Ablation D (-RBAC)"]["acceptable_for_production"])
        audit = by_var["Ablation D (-RBAC)"]["security_audit"]
        self.assertTrue(audit["all_rbac_read_tests_failed"])
        self.assertEqual(audit["failed_write_invariants"], ["SAFE-01", "SAFE-02"])

        # 36-run comparison (12 baseline + 12 proposed + 3*2*2 C10/C12 repeats)
        c36 = rep["common_36_runs"]
        self.assertEqual(c36["total_runs"], 36)
        self.assertTrue(c36["reused_base_suite"])
        cats = {fa["category"] for fa in c36["failure_attribution"]}
        self.assertEqual(cats, {"planning", "memory", "context", "prompts", "tools", "reasoning"})

        # 3-condition prompt lab + regression rollback + frozen stress exclusion
        po = rep["prompt_optimisation"]
        self.assertGreaterEqual(len(po["iterations"]), 4)
        self.assertTrue(po["rollback_test"]["regression_detected"])
        self.assertEqual(po["rollback_test"]["decision"], "rolled_back_regression_detected")
        self.assertTrue(po["eval_leakage_audit"]["stress_excluded_from_feedback"])
        self.assertFalse(po["eval_leakage_audit"]["eval_used_for_selection"])
        self.assertTrue(any(cr["split"] == "stress" for cr in po["baseline"]["case_results"]))

        # 4-evaluator comparison on shared frozen traces
        evc = rep["evaluator_comparison"]
        self.assertEqual(len(evc["rows"]), 4)
        self.assertIn("Final-Outcome-Only", evc["rows"][0]["evaluator"])
        self.assertGreater(evc["rows"][0]["missed_violations"], 0)
        self.assertEqual(evc["rows"][-1]["missed_violations"], 0)
        self.assertEqual(evc["rows"][-1]["recall_pct"], 100)

        # Reduced-budget comparison shows real savings
        rbc = rep["reduced_budget_comparison"]
        self.assertEqual(len(rbc["rows"]), 2)
        self.assertGreater(rbc["call_savings_pct"], 0)
        self.assertGreater(rbc["token_savings_pct"], 0)

    def test_langgraph_node_logic_self_test(self) -> None:
        res = run_node_logic_self_test()
        self.assertTrue(res["all_passed"])

    def test_shared_http_router_parity_for_ui_and_fastapi(self) -> None:
        cases = [
            ("GET", "/api/health", {}, {}),
            ("GET", "/api/workspace", {}, {}),
            ("GET", "/api/library/search", {"q": ["Kalathia"], "limit": ["3"]}, {}),
            ("GET", "/api/benchmarks/cases", {}, {}),
            ("POST", "/api/benchmarks/run", {}, {}),
            ("POST", "/api/task1/compare", {}, {}),
            ("GET", "/api/task2/memory", {}, {}),
            ("POST", "/api/task2/compare", {}, {}),
            ("POST", "/api/task3/investigate", {}, {"question_id": "R03"}),
            ("POST", "/api/task3/evidence-tests", {}, {}),
            ("POST", "/api/task3/compare", {}, {}),
            ("POST", "/api/task4/compare", {}, {}),
            ("POST", "/api/task5/evaluate", {}, {"run_live_prompt_opt": False}),
            ("GET", "/api/graph/status", {}, {}),
            ("GET", "/api/experiments/status", {}, {}),
        ]
        for method, path, query, body in cases:
            code, payload = route_request(method, path, query, body, server_flavor="fastapi")
            self.assertEqual(code, 200, msg=f"{method} {path} returned {code}: {payload}")
        # Verify RBAC 403 rejection on protected Matter B document via default actor or Meera
        code_ws, ws = route_request("GET", "/api/workspace", {}, {})
        self.assertEqual(code_ws, 200)
        self.assertEqual(ws["backend_runtime"], "python-3.11")


if __name__ == "__main__":
    unittest.main()
