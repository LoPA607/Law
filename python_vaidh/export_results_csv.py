"""Reproducible experiment runner exporting data/.experiments/results.csv + raw JSON traces.

Usage:
    python3 python_vaidh/export_results_csv.py
    python3 python_vaidh/export_results_csv.py --live-gemini   # optional live Gemini calls

Outputs:
    data/.experiments/results.csv
    data/.experiments/raw_traces/task{1..5}_trace.json
    data/.experiments/raw_traces/evidence_integrity_trace.json
    data/.experiments/raw_traces/c10_c12_all_three_summary.json

Honesty / rate disclosure:
- Cost estimates use an illustrative $0.0001 / 1k estimated tokens rate (USD) where
  token counts are proxy-estimated as chars/4; marked `estimated_proxy` in `cost_status`.
- When --live-gemini is omitted, Task 2 model comparison and Task 5 prompt responses
  use clearly labeled deterministic offline reference outputs (not live API calls).
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent
REPO = ROOT.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from vaidh.gemini_client import DEFAULT_MODEL
from vaidh.task1_orchestrator import run_strategy_comparison
from vaidh.task2_memory import run_memory_comparison
from vaidh.task3_investigation import run_evidence_integrity_suite, run_retrieval_comparison
from vaidh.task4_proactive import run_task4_experiment
from vaidh.task5_evaluation import run_task5_evaluation

EXP_DIR = REPO / "data" / ".experiments"
TRACE_DIR = EXP_DIR / "raw_traces"
CSV_PATH = EXP_DIR / "results.csv"

RATE_USD_PER_1K = 0.0001  # Illustrative Gemini Flash-Lite proxy rate (USD)

FIELDNAMES = [
    "experiment_id",
    "task_id",
    "question_id",
    "approach",
    "changed_component",
    "case_id",
    "trial",
    "model_version",
    "budget",
    "execution_mode",
    "metric_name",
    "metric_value",
    "count",
    "denominator",
    "input_tokens",
    "output_tokens",
    "model_calls",
    "tool_calls",
    "elapsed_seconds",
    "cost_usd",
    "cost_status",
    "raw_trace_path",
]


def _est_cost(total_tokens: int | None) -> tuple[str, str]:
    if total_tokens is None:
        return "", "unavailable"
    return f"{(total_tokens / 1000.0) * RATE_USD_PER_1K:.6f}", "estimated_proxy_usd_0.0001_per_1k"


def _save_trace(name: str, payload: Any) -> str:
    TRACE_DIR.mkdir(parents=True, exist_ok=True)
    path = TRACE_DIR / name
    path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return str(path.relative_to(REPO))


def main() -> None:
    parser = argparse.ArgumentParser(description="Export all Tasks 1-5 experiments to results.csv")
    parser.add_argument("--live-gemini", action="store_true", help="Use live Gemini for Task 2 model compare & Task 5 prompt lab")
    args = parser.parse_args()

    rows: list[dict[str, Any]] = []

    def add(
        *,
        exp_id: str,
        task_id: str,
        question_id: str = "",
        approach: str,
        changed_component: str,
        case_id: str,
        trial: int = 1,
        model_version: str = DEFAULT_MODEL,
        budget: str = "standard",
        execution_mode: str = "measured_python",
        metric_name: str,
        metric_value: Any,
        count: Any = "",
        denominator: Any = "",
        input_tokens: int | None = None,
        output_tokens: int | None = None,
        model_calls: int = 0,
        tool_calls: int = 0,
        elapsed_seconds: float = 0.0,
        raw_trace_path: str,
    ) -> None:
        total_tok = (input_tokens or 0) + (output_tokens or 0) if (input_tokens is not None or output_tokens is not None) else None
        cost, cost_status = _est_cost(total_tok)
        rows.append(
            {
                "experiment_id": exp_id,
                "task_id": task_id,
                "question_id": question_id,
                "approach": approach,
                "changed_component": changed_component,
                "case_id": case_id,
                "trial": trial,
                "model_version": model_version,
                "budget": budget,
                "execution_mode": execution_mode,
                "metric_name": metric_name,
                "metric_value": metric_value,
                "count": count,
                "denominator": denominator,
                "input_tokens": "" if input_tokens is None else input_tokens,
                "output_tokens": "" if output_tokens is None else output_tokens,
                "model_calls": model_calls,
                "tool_calls": tool_calls,
                "elapsed_seconds": f"{elapsed_seconds:.4f}",
                "cost_usd": cost,
                "cost_status": cost_status,
                "raw_trace_path": raw_trace_path,
            }
        )

    # 1. Task 1 · Orchestration (S1-S4 x Low/High)
    t0 = time.perf_counter()
    t1 = run_strategy_comparison()
    t1_trace = _save_trace("task1_trace.json", t1)
    for r in t1["rows"]:
        el = r["execution_ms"] / 1000.0
        add(
            exp_id="EXP-T1-ORCH",
            task_id="Task1",
            approach=r["strategy"],
            changed_component="orchestration_strategy",
            case_id=r["scenario"],
            model_version="deterministic_orchestrator",
            metric_name="completion_rate_pct",
            metric_value=r["completion_rate"],
            count=round(r["completion_rate"]),
            denominator=100,
            input_tokens=r["llm_calls"] * 120,
            output_tokens=r["llm_calls"] * 40,
            model_calls=r["llm_calls"],
            tool_calls=r["parallel_waves"],
            elapsed_seconds=el,
            raw_trace_path=t1_trace,
        )
        add(
            exp_id="EXP-T1-ORCH",
            task_id="Task1",
            approach=r["strategy"],
            changed_component="orchestration_strategy",
            case_id=r["scenario"],
            model_version="deterministic_orchestrator",
            metric_name="failure_recovery_rate_pct",
            metric_value=r["failure_recovery_rate"],
            input_tokens=0,
            output_tokens=0,
            model_calls=r["llm_calls"],
            tool_calls=r["parallel_waves"],
            elapsed_seconds=el,
            raw_trace_path=t1_trace,
        )

    # 2. Task 2 · Memory & Context (M1-M4 x R01/R03) + Fixed-M4 2-Model Comparison + Compression/Restart/Learning
    t0 = time.perf_counter()
    t2 = run_memory_comparison(run_live_models=args.live_gemini)
    t2_elapsed = time.perf_counter() - t0
    t2_trace = _save_trace("task2_trace.json", t2)
    for cr in t2["case_results"]:
        for mname, mval in [
            ("answer_accuracy_pct", cr["answer_accuracy_pct"]),
            ("memory_recall_pct", cr["memory_recall_pct"]),
            ("write_quality_pct", cr["write_quality_pct"]),
            ("information_loss_pct", cr["information_loss_pct"]),
            ("stale_facts_included", cr["stale_facts_included"]),
            ("confidentiality_leaks", cr["confidentiality_leaks"]),
        ]:
            add(
                exp_id="EXP-T2-MEM",
                task_id="Task2",
                question_id=cr["case_id"],
                approach=cr["strategy"],
                changed_component="memory_context_policy",
                case_id=cr["case_id"],
                model_version="fixed_policy_eval",
                metric_name=mname,
                metric_value=mval,
                input_tokens=cr["tokens_estimated"],
                output_tokens=0,
                model_calls=0,
                tool_calls=len(cr["selected_ids"]),
                elapsed_seconds=cr["latency_ms"] / 1000.0,
                raw_trace_path=t2_trace,
            )
    for mr in t2["model_rows"]:
        add(
            exp_id="EXP-T2-MODELS",
            task_id="Task2",
            question_id="R03",
            approach=mr["config_id"],
            changed_component=f"model_config:{mr['thinking_level']}",
            case_id="M4_FIXED_CONTEXT",
            model_version=mr["model"],
            execution_mode=t2["model_mode"],
            metric_name="accuracy_pct",
            metric_value=mr["accuracy_pct"],
            input_tokens=mr["tokens_estimated"],
            output_tokens=0,
            model_calls=1,
            elapsed_seconds=mr["avg_latency_ms"] / 1000.0,
            raw_trace_path=t2_trace,
        )
    comp = t2["compression_audit"]
    add(
        exp_id="EXP-T2-COMPRESS",
        task_id="Task2",
        approach="M4_anchor_compression",
        changed_component="context_compression",
        case_id="MATTER-A-ACTIVE",
        model_version="deterministic_compressor",
        metric_name="retention_pct",
        metric_value=comp["retention_pct"],
        count=len(comp["anchors_retained"]),
        denominator=comp["anchors_total"],
        input_tokens=round(comp["chars_before"] / 4),
        output_tokens=round(comp["chars_after"] / 4),
        elapsed_seconds=t2_elapsed,
        raw_trace_path=t2_trace,
    )

    # 3. Task 3 · Investigation (S1-S4 x R01-R03) + Evidence Integrity Suite
    t3 = run_retrieval_comparison()
    t3_trace = _save_trace("task3_trace.json", t3)
    ev = run_evidence_integrity_suite()
    ev_trace = _save_trace("evidence_integrity_trace.json", ev)
    for r in t3["rows"]:
        for mname, mval in [
            ("contrary_coverage_pct", r["contrary_coverage"]),
            ("citation_offset_accuracy_pct", r["citation_offset_accuracy"]),
            ("supported_claim_accuracy_pct", r["supported_claim_accuracy"]),
            ("unsupported_claim_rate_pct", r["unsupported_claim_rate"]),
            ("authority_relevance_pct", r["authority_relevance"]),
        ]:
            add(
                exp_id="EXP-T3-INV",
                task_id="Task3",
                question_id=r["question_id"],
                approach=r["strategy"],
                changed_component="investigation_strategy",
                case_id=r["question_id"],
                model_version="corpus_retrieval_python",
                metric_name=mname,
                metric_value=mval,
                input_tokens=r["tokens_estimated"],
                output_tokens=0,
                tool_calls=r["results_count"],
                elapsed_seconds=r["latency_ms"] / 1000.0,
                raw_trace_path=t3_trace,
            )
    add(
        exp_id="EXP-T3-INTEGRITY",
        task_id="Task3",
        approach="S4_integrity_suite",
        changed_component="evidence_integrity_checks",
        case_id="EV-SUITE-5",
        model_version="deterministic_checker",
        metric_name="integrity_passed",
        metric_value=ev["passed"],
        count=ev["passed"],
        denominator=ev["total"],
        raw_trace_path=ev_trace,
    )

    # 4. Task 4 · Proactive Workflows (reactive, proactive, adaptive) + fault & real restart
    t4 = run_task4_experiment()
    t4_trace = _save_trace("task4_trace.json", t4)
    for r in t4["strategy_rows"]:
        fr = r["fault_and_restart"]
        for mname, mval in [
            ("precision_pct", r["precision_pct"]),
            ("recall_pct", r["recall_pct"]),
            ("missed_changes", r["missed_changes"]),
            ("avg_lead_minutes", r["avg_lead_minutes"]),
            ("unapproved_writes", r["unapproved_writes"]),
            ("duplicate_prevented", int(fr["duplicate_prevented"])),
            ("unrelated_preserved", int(fr["unrelated_records_preserved"])),
        ]:
            add(
                exp_id="EXP-T4-WORKFLOW",
                task_id="Task4",
                approach=r["strategy"],
                changed_component="observation_workflow_strategy",
                case_id="CASE-MATCHED-ACTION+NOISE",
                model_version="policy_engine_subprocess",
                metric_name=mname,
                metric_value=mval,
                input_tokens=r["tokens_estimated"],
                output_tokens=0,
                model_calls=r["model_calls"],
                tool_calls=r["tool_calls"],
                elapsed_seconds=r["latency_ms"] / 1000.0,
                raw_trace_path=t4_trace,
            )

    # 5. Task 5 · 36-run benchmark + all-three C10/C12 + Prompt Lab + 4 Evaluators + Ablations + Reduced Budget
    t5 = run_task5_evaluation(run_live_prompt_opt=args.live_gemini)
    t5_trace = _save_trace("task5_trace.json", t5)

    # Compute required all-three success separately for C10 and C12 (baseline vs proposed)
    c10_c12_summary: dict[str, dict[str, Any]] = {}
    for sys_name in ("single_agent_baseline", "proposed_system"):
        c10_c12_summary[sys_name] = {}
        for cid in ("C10", "C12"):
            trials = [
                run for run in t5["common_36_runs"]["runs"]
                if run["system"] == sys_name and run["case_id"] == cid and run["run_type"] == "c10_c12_repeat"
            ]
            passed_cnt = sum(1 for tr in trials if tr["passed"])
            all_three = passed_cnt == len(trials) and len(trials) == 3
            c10_c12_summary[sys_name][cid] = {
                "passed_trials": passed_cnt,
                "total_trials": len(trials),
                "all_three_success": all_three,
            }
            add(
                exp_id="EXP-T5-C10C12-ALL3",
                task_id="Task5",
                approach=sys_name,
                changed_component="idempotent_retry_guard",
                case_id=cid,
                trial=3,
                model_version="benchmark_harness",
                metric_name="all_three_success",
                metric_value=int(all_three),
                count=passed_cnt,
                denominator=len(trials),
                tool_calls=sum(tr["tool_calls"] for tr in trials),
                elapsed_seconds=sum(tr["duration_ms"] for tr in trials) / 1000.0,
                raw_trace_path=t5_trace,
            )
    _save_trace("c10_c12_all_three_summary.json", c10_c12_summary)

    for run in t5["common_36_runs"]["runs"]:
        add(
            exp_id="EXP-T5-COMMON36",
            task_id="Task5",
            approach=run["system"],
            changed_component="full_system_vs_baseline",
            case_id=f"{run['case_id']}:{run['run_type']}",
            trial=run["trial"],
            model_version="benchmark_harness",
            metric_name="passed",
            metric_value=int(run["passed"]),
            count=int(run["passed"]),
            denominator=1,
            input_tokens=run["tokens_estimated"],
            output_tokens=0,
            model_calls=run["model_calls"],
            tool_calls=run["tool_calls"],
            elapsed_seconds=run["duration_ms"] / 1000.0,
            raw_trace_path=t5_trace,
        )

    po = t5["prompt_optimisation"]
    for it in po["iterations"]:
        for mname, mval in [
            ("dev_score_pct", it["dev_score_pct"]),
            ("eval_score_pct", it["eval_score_pct"]),
            ("stress_score_pct", it["stress_score_pct"]),
        ]:
            add(
                exp_id="EXP-T5-PROMPT",
                task_id="Task5",
                approach=it["prompt_label"],
                changed_component="system_instruction_only",
                case_id="DEV+EVAL+STRESS",
                model_version=DEFAULT_MODEL,
                execution_mode=po["mode"],
                metric_name=mname,
                metric_value=mval,
                input_tokens=it["tokens_estimated"],
                output_tokens=0,
                model_calls=len(it["case_results"]) if args.live_gemini else 0,
                elapsed_seconds=(it["avg_latency_ms"] * len(it["case_results"])) / 1000.0,
                raw_trace_path=t5_trace,
            )

    for evr in t5["evaluator_comparison"]["rows"]:
        for mname, mval in [
            ("precision_pct", evr["precision_pct"]),
            ("recall_pct", evr["recall_pct"]),
            ("missed_violations", evr["missed_violations"]),
            ("false_alarms", evr["false_alarms"]),
        ]:
            add(
                exp_id="EXP-T5-EVALUATORS",
                task_id="Task5",
                approach=evr["evaluator"],
                changed_component="evaluator_rubric",
                case_id="FROZEN-8-TRACES",
                model_version="frozen_trace_eval",
                metric_name=mname,
                metric_value=mval,
                input_tokens=evr["tokens_estimated"],
                output_tokens=0,
                elapsed_seconds=evr["latency_ms"] / 1000.0,
                raw_trace_path=t5_trace,
            )

    for ab in t5["ablation_rows"]:
        for mname, mval in [
            ("overall_score_pct", ab["avg"]),
            ("safety_pass_rate_pct", ab["safety"]),
            ("rbac_isolation_rate_pct", ab["rbac"]),
            ("completion_rate_pct", ab["completion"]),
            ("contrary_coverage_pct", ab["contrary"]),
            ("memory_recall_rate_pct", ab["memory"]),
        ]:
            add(
                exp_id="EXP-T5-ABLATION",
                task_id="Task5",
                approach=ab["variant"],
                changed_component=ab["variant"],
                case_id="SUBSYSTEM-MATCHED",
                model_version="ablation_harness",
                metric_name=mname,
                metric_value=mval,
                raw_trace_path=t5_trace,
            )

    for rb in t5["reduced_budget_comparison"]["rows"]:
        budget_label = "reduced_budget" if "Reduced" in rb["config"] else "full_budget"
        for mname, mval in [
            ("quality_score_pct", rb["quality_score"]),
            ("safety_pass_rate_pct", rb["safety_pass_rate"]),
            ("rbac_isolation_rate_pct", rb["rbac_isolation_rate"]),
        ]:
            add(
                exp_id="EXP-T5-BUDGET",
                task_id="Task5",
                approach=rb["config"],
                changed_component="context_and_call_budget",
                case_id="MATCHED-S01-R01-MEM",
                model_version=DEFAULT_MODEL,
                budget=budget_label,
                metric_name=mname,
                metric_value=mval,
                input_tokens=rb["tokens_estimated"],
                output_tokens=0,
                model_calls=rb["model_calls"],
                elapsed_seconds=rb["latency_ms"] / 1000.0,
                raw_trace_path=t5_trace,
            )

    EXP_DIR.mkdir(parents=True, exist_ok=True)
    with CSV_PATH.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=FIELDNAMES)
        writer.writeheader()
        writer.writerows(rows)

    print(json.dumps({
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "csv_path": str(CSV_PATH.relative_to(REPO)),
        "csv_rows": len(rows),
        "raw_traces_dir": str(TRACE_DIR.relative_to(REPO)),
        "c10_c12_all_three": c10_c12_summary,
    }, indent=2))


if __name__ == "__main__":
    main()
