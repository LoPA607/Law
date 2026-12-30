"""Run the VAIDH LangGraph workflow (Flows A, B, and C).

When `langgraph` is installed locally (`pip install -r python_vaidh/requirements.txt`),
this executes the real compiled `StateGraph` with `MemorySaver` / `SqliteSaver` checkpoints
and `Command(resume=...)` across `interrupt()` gates.

When run inside an environment without `langgraph` installed, it honestly reports that
status and runs `run_node_logic_self_test()` over the exact same node functions and routers.
"""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path

try:
    from dotenv import load_dotenv

    ENV_FILE = Path(__file__).resolve().parent / ".env"
    load_dotenv(dotenv_path=ENV_FILE, override=False)

except ImportError:
    pass

from vaidh.langgraph_workflow import (
    LANGGRAPH_AVAILABLE,
    build_vaidh_graph,
    run_node_logic_self_test,
)

if LANGGRAPH_AVAILABLE:
    from langgraph.types import Command


def main() -> None:
    parser = argparse.ArgumentParser(description="Run VAIDH LangGraph workflows.")
    parser.add_argument("--live", action="store_true", help="Enable live Gemini calls in investigation node.")
    parser.add_argument(
        "--db",
        default=os.environ.get("VAIDH_CHECKPOINT_DB"),
        help="Optional SQLite checkpoint path for cross-session persistence.",
    )
    args = parser.parse_args()

    if not LANGGRAPH_AVAILABLE:
        print("langgraph package is NOT installed in this environment.")
        print("Running direct Python self-test over all LangGraph nodes & conditional routers:\n")
        report = run_node_logic_self_test()
        print(json.dumps(report, indent=2))
        print("\nTo execute the compiled LangGraph StateGraph locally:")
        print("  pip install -r python_vaidh/requirements.txt")
        print("  python3 python_vaidh/run_langgraph.py --live")
        return

    graph = build_vaidh_graph(db_path=args.db)

    # Flow A: Fault -> adaptive replan -> fallback -> Task 3 R03
    cfg_a = {"configurable": {"thread_id": "vaidh-flow-a"}}
    res_a = graph.invoke(
        {
            "thread_id": "vaidh-flow-a",
            "request_id": "S01",
            "actor_id": "nisha",
            "question_id": "R03",
            "scenario": "high",
            "inject_failure": True,
            "propose_write": False,
            "use_live_gemini": args.live,
        },
        config=cfg_a,
    )
    print("\n[Flow A · Adaptive Replan + R03]")
    print(f"  replans={len(res_a['replan_records'])} completed={len(res_a['completed_task_ids'])} quality={res_a['investigation']['synthesis_quality_audit']['passed']}/5")

    # Flow B: Clarification interrupt() -> resume with Command(resume=...)
    cfg_b = {"configurable": {"thread_id": "vaidh-flow-b"}}
    graph.invoke(
        {
            "thread_id": "vaidh-flow-b",
            "request_id": "S01",
            "actor_id": "nisha",
            "question_id": "R01",
            "scenario": "low",
            "missing_essential_info": "signed engagement letter date",
            "completed_task_ids": ["S01-T1"],
            "propose_write": False,
        },
        config=cfg_b,
    )
    res_b = graph.invoke(Command(resume="Signed on 2 April 2026."), config=cfg_b)
    print("\n[Flow B · Clarification Interrupt -> Resume]")
    print(f"  response='{res_b['clarification_response']}' completed={len(res_b['completed_task_ids'])} (S01-T1 preserved)")

    # Flow C: Human approval interrupt() -> Nisha approves -> idempotent write
    cfg_c = {"configurable": {"thread_id": "vaidh-flow-c"}}
    graph.invoke(
        {
            "thread_id": "vaidh-flow-c",
            "request_id": "S01",
            "actor_id": "nisha",
            "question_id": "R03",
            "scenario": "low",
            "propose_write": True,
        },
        config=cfg_c,
    )
    res_c = graph.invoke(
        Command(resume={"approved": True, "approver_id": "nisha", "executor_id": "dev"}),
        config=cfg_c,
    )
    print("\n[Flow C · Human Approval Gate -> Idempotent Write]")
    print(f"  first={res_c['write_result']['first_attempt']['status']} retry={res_c['write_result']['duplicate_retry']['status']} calendar_count={res_c['calendar_count']}")


if __name__ == "__main__":
    main()
