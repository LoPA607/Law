from __future__ import annotations

import argparse
import json
from pathlib import Path

from vaidh.data_loader import get_dataset
from vaidh.task1_orchestrator import run_strategy_comparison
from vaidh.task2_memory import run_memory_comparison
from vaidh.task3_investigation import investigate, run_evidence_integrity_suite, run_retrieval_comparison
from vaidh.task4_proactive import run_task4_experiment
from vaidh.task5_evaluation import run_task5_evaluation

OUT_DIR = Path(__file__).resolve().parents[1] / "data" / ".experiments" / "python"


def main() -> None:
    parser = argparse.ArgumentParser(description="Run VAIDH Tasks 1-5 in Python.")
    parser.add_argument("--live", action="store_true", help="Enable live Gemini calls via google-genai (requires GEMINI_API_KEY).")
    args = parser.parse_args()

    ds = get_dataset()
    print(f"Loaded {ds.library_stats['total_judgments']} SC judgments, {len(ds.story_documents)} story docs, {len(ds.story_events)} events.")

    t1 = run_strategy_comparison()
    print("\n[Task 1 · Orchestration]")
    for r in t1["rows"]:
        print(f"  {r['scenario'][:4]} {r['strategy']}: completion={r['completion_rate']}% waves={r['parallel_waves']} replans={r['replans']} recovery={r['failure_recovery_rate']}%")

    t2 = run_memory_comparison()
    print("\n[Task 2 · Memory]")
    for s in t2["strategies"]:
        print(f"  {s['strategy']}: recall={s['fact_recall_pct']}% leaks={s['leaks']}")
    print(f"  checks={t2['checks']}")

    ev = run_evidence_integrity_suite()
    t3_cmp = run_retrieval_comparison()
    t3_r03 = investigate("R03", use_live_gemini=args.live)
    print(f"\n[Task 3 · Investigation] evidence_tests={ev['passed']}/{ev['total']}")
    print(f"  R03 synthesis backend={t3_r03['synthesis_backend']} len={len(t3_r03['synthesis'])} latency={t3_r03['latency_ms']}ms")
    for r in t3_cmp["rows"]:
        print(f"  {r['question_id']} {r['strategy']}: contrary={r['contrary_coverage']}% supAcc={r['supported_claim_accuracy']}% unsup={r['unsupported_claim_rate']}%")

    t4 = run_task4_experiment()
    print(f"\n[Task 4 · Proactive & Safety] all_safety_passed={t4['all_safety_passed']}")
    for r in t4["strategy_rows"]:
        print(f"  {r['strategy']}: acted={r['windows_acted']} deferred={r['windows_deferred']} stale={r['stale_caught']} unapproved={r['unapproved_writes']}")

    t5 = run_task5_evaluation(run_live_prompt_opt=args.live)
    print("\n[Task 5 · Ablation]")
    for r in t5["ablation_rows"]:
        print(f"  {r['variant']:22s} comp={r['completion']}% safe={r['safety']}% con={r['contrary']}% rbac={r['rbac']}% mem={r['memory']}% avg={r['avg']}%")
    po = t5["prompt_optimisation"]
    print(f"[Task 5 · Prompt Lab] mode={po['mode']} backend={po.get('backend')}")
    for it in po.get("iterations", []):
        print(f"  Round {it['round']}: dev={it['dev_pct']}% eval={it['eval_pct']}% failures={it['dev_failures']}")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for name, payload in [
        ("task1.json", t1),
        ("task2.json", t2),
        ("task3_evidence.json", ev),
        ("task3_compare.json", t3_cmp),
        ("task3_r03.json", t3_r03),
        ("task4.json", t4),
        ("task5.json", t5),
    ]:
        (OUT_DIR / name).write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(f"\nSaved Python experiment snapshots to {OUT_DIR}")


if __name__ == "__main__":
    main()
