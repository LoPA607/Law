"""Real LangGraph workflow for Mehta & Rao Legal (VAIDH Tasks 1-4).

Install dependencies locally with:
    pip install -r python_vaidh/requirements.txt

Then run:
    python3 python_vaidh/run_langgraph.py

Design note:
- Uses real LangGraph APIs (`StateGraph`, `START`, `END`, `interrupt`, `Command`,
  `MemorySaver`, and optional `SqliteSaver` checkpointer for cross-session persistence).
- Every node and router is a plain Python function over `VaidhState` so node logic,
  RBAC isolation, DAG replanning, clarification pause/resume, and safe writes can also
  be unit-tested directly without LangGraph installed.
"""

from __future__ import annotations

import operator
import sqlite3
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from typing import Annotated, Any, Literal, TypedDict

from .data_loader import get_dataset
from .policy_engine import (
    SandboxState,
    apply_documents,
    create_initial_state,
    execute_approved_action,
    grant_approval,
)
from .task1_orchestrator import build_scenario_tasks, validate_dag
from .task2_memory import get_accessible_memory
from .task3_investigation import investigate, run_evidence_integrity_suite

# Optional LangGraph imports — cleanly guarded so node tests still run when pip isn't available
try:
    from langgraph.checkpoint.memory import MemorySaver
    from langgraph.graph import END, START, StateGraph
    from langgraph.types import Command, interrupt

    LANGGRAPH_AVAILABLE = True
except ImportError:
    LANGGRAPH_AVAILABLE = False
    MemorySaver = None  # type: ignore[assignment]
    END = "__end__"  # type: ignore[assignment]
    START = "__start__"  # type: ignore[assignment]
    StateGraph = None  # type: ignore[assignment]
    Command = None  # type: ignore[assignment]
    interrupt = None  # type: ignore[assignment]

try:
    from langgraph.checkpoint.sqlite import SqliteSaver  # type: ignore[import-not-found]
except ImportError:
    SqliteSaver = None  # type: ignore[assignment]


class VaidhState(TypedDict, total=False):
    # Input configuration
    thread_id: str
    request_id: str
    actor_id: str
    question_id: str
    scenario: Literal["low", "high"]
    inject_failure: bool
    missing_essential_info: str | None
    propose_write: bool
    use_live_gemini: bool

    # Task 1: Orchestration & adaptive replanning
    tasks: list[dict[str, Any]]
    dag_valid: bool
    completed_task_ids: list[str]
    failed_task_ids: list[str]
    replan_records: list[dict[str, Any]]
    clarification_question: str | None
    clarification_response: str | None

    # Task 2: RBAC-filtered memory
    memory_context: list[dict[str, Any]]
    memory_denied_count: int

    # Task 3: Balanced evidence investigation
    investigation: dict[str, Any]
    evidence_integrity: dict[str, Any]

    # Task 4: Safe human-in-the-loop write staging & commit
    pending_approval_id: str | None
    approval_decision: dict[str, Any] | None
    write_result: dict[str, Any] | None
    calendar_count: int

    # Audit log (accumulates via LangGraph reducer)
    audit_log: Annotated[list[str], operator.add]


def _append_log(state: VaidhState, msg: str) -> list[str]:
    ts = datetime.now(timezone.utc).isoformat(timespec="seconds")
    return [f"[{ts}] {msg}"]


# ---------------------------------------------------------------------------
# Graph Nodes (pure Python over VaidhState)
# ---------------------------------------------------------------------------


def plan_dag_node(state: VaidhState) -> dict[str, Any]:
    """Task 1: Decompose request into validated DAG with Kahn cycle detection."""
    request_id = state.get("request_id", "S01")
    scenario = state.get("scenario", "high")
    tasks = build_scenario_tasks(scenario, request_id)
    check = validate_dag(tasks)
    if not check["valid"]:
        raise ValueError(f"Invalid DAG: missing={check['missing_deps']} cycle={check['cycle_nodes']}")

    missing = state.get("missing_essential_info")
    question = None
    if missing and not state.get("clarification_response"):
        question = (
            f"Essential information is missing before continuing {request_id}: {missing}. "
            "Please provide the confirmed detail to resume without rerunning completed tasks."
        )

    return {
        "tasks": tasks,
        "dag_valid": check["valid"],
        "completed_task_ids": list(state.get("completed_task_ids") or []),
        "failed_task_ids": [],
        "replan_records": [],
        "clarification_question": question,
        "audit_log": _append_log(
            state,
            f"plan_dag: created {len(tasks)} nodes for {request_id} ({scenario}); valid={check['valid']}; needs_clarification={bool(question)}",
        ),
    }


def load_memory_rbac_node(state: VaidhState) -> dict[str, Any]:
    """Task 2: Load persistent memory strictly filtered by actor RBAC permissions."""
    ds = get_dataset()
    actor_id = state.get("actor_id", "nisha")
    actor = ds.actors_by_id.get(actor_id)
    if not actor:
        raise ValueError(f"Unknown actor_id: {actor_id}")

    items, denied = get_accessible_memory(
        actor, query="hearing date numbered review briefs procedural outcome"
    )
    return {
        "memory_context": [
            {"id": m["id"], "matter": m["matter"], "visibility": m["visibility"], "text": m["text"]}
            for m in items
        ],
        "memory_denied_count": denied,
        "audit_log": _append_log(
            state,
            f"load_memory_rbac: actor={actor_id} allowed={len(items)} denied={denied}",
        ),
    }


def clarify_node(state: VaidhState) -> dict[str, Any]:
    """Pause for essential user input; accept an already supplied response in direct tests."""
    question = state.get("clarification_question") or "Please provide the missing essential fact."

    # A supplied response is used by direct node tests and by non-LangGraph callers.
    # In the real graph, the initial call has no response and invokes interrupt();
    # LangGraph resumes that same interrupt with the user's answer.
    if state.get("clarification_response"):
        answer = str(state["clarification_response"])
    elif not LANGGRAPH_AVAILABLE:
        raise RuntimeError(f"INTERRUPT_CLARIFICATION: {question}")
    else:
        answer = str(interrupt({"type": "clarification_required", "question": question}))

    return {
        "clarification_response": answer,
        "clarification_question": None,
        "audit_log": _append_log(state, f"clarify: resumed with response='{answer[:80]}'"),
    }


def execute_wave_node(state: VaidhState) -> dict[str, Any]:
    """Task 1: Execute all ready dependency-satisfied DAG tasks concurrently, preserving completed outputs."""
    tasks = [dict(t) for t in (state.get("tasks") or [])]
    inject_failure = bool(state.get("inject_failure"))
    completed_ids = set(state.get("completed_task_ids") or [])
    task_map = {t["id"]: t for t in tasks}
    failed_ids: list[str] = []

    def _run_one(t: dict[str, Any]) -> dict[str, Any]:
        if t["id"] in completed_ids or t["status"] == "completed":
            t["status"] = "completed"
            t["preserved"] = True
            return t
        t["attempts"] = int(t.get("attempts", 0)) + 1
        if inject_failure and t["id"].endswith("-T3") and not t["id"].endswith("-FB"):
            t["status"] = "failed"
            t["error"] = "Simulated bank-statement feed timeout."
        else:
            t["status"] = "completed"
            t["output"] = f"Completed {t['id']} ({t['capability']})."
        return t

    waves = 0
    with ThreadPoolExecutor(max_workers=3) as pool:
        while True:
            ready = [
                t
                for t in tasks
                if t["status"] == "pending"
                and all(task_map[d]["status"] == "completed" for d in t["dependencies"] if d in task_map)
            ]
            if not ready:
                break
            waves += 1
            batch = ready[:3]
            for t in batch:
                t["wave"] = waves
                t["status"] = "running"
            list(pool.map(_run_one, batch))

            failed_now = [t for t in batch if t["status"] == "failed"]
            if failed_now:
                failed_ids.extend(t["id"] for t in failed_now)
                changed = True
                while changed:
                    changed = False
                    for t in tasks:
                        if t["status"] == "pending" and any(
                            task_map[d]["status"] in ("failed", "blocked")
                            for d in t["dependencies"]
                            if d in task_map
                        ):
                            t["status"] = "blocked"
                            changed = True
                break

    new_completed = sorted({t["id"] for t in tasks if t["status"] == "completed"})
    return {
        "tasks": tasks,
        "completed_task_ids": new_completed,
        "failed_task_ids": failed_ids,
        "audit_log": _append_log(
            state,
            f"execute_wave: waves={waves} completed={len(new_completed)} failed={failed_ids}",
        ),
    }


def replan_dag_node(state: VaidhState) -> dict[str, Any]:
    """Task 1: Adaptive replanning — insert fallback node, rewire dependents, transitively unblock."""
    tasks = [dict(t) for t in (state.get("tasks") or [])]
    task_map = {t["id"]: t for t in tasks}
    failed_ids = list(state.get("failed_task_ids") or [])
    replans = list(state.get("replan_records") or [])
    preserved = [t["id"] for t in tasks if t["status"] == "completed"]
    affected = [t["id"] for t in tasks if t["status"] == "blocked"]

    added: list[str] = []
    for fid in failed_ids:
        fb_id = f"{fid}-FB"
        if fb_id in task_map:
            continue
        fb = {
            "id": fb_id,
            "title": f"Fallback evidence-gap handler for {fid}",
            "capability": "verification",
            "dependencies": [],
            "status": "completed",
            "attempts": 1,
            "output": "Recorded missing bank transfer proof as an unresolved gap so remaining work proceeds.",
        }
        tasks.append(fb)
        task_map[fb_id] = fb
        added.append(fb_id)
        for t in tasks:
            if fid in t["dependencies"]:
                t["dependencies"] = [fb_id if d == fid else d for d in t["dependencies"]]

    unblocked = True
    while unblocked:
        unblocked = False
        for t in tasks:
            if t["status"] == "blocked" and all(
                task_map[d]["status"] not in ("failed", "blocked")
                for d in t["dependencies"]
                if d in task_map
            ):
                t["status"] = "pending"
                unblocked = True

    rev_check = validate_dag(tasks)
    replans.append(
        {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "reason": f"Recovered from failed node(s) {failed_ids} by inserting fallback {added}.",
            "affected_task_ids": affected,
            "preserved_task_ids": preserved,
            "added_task_ids": added,
            "revised_dag_valid": rev_check["valid"],
        }
    )

    return {
        "tasks": tasks,
        "dag_valid": rev_check["valid"],
        "failed_task_ids": [],
        "replan_records": replans,
        "completed_task_ids": sorted({t["id"] for t in tasks if t["status"] == "completed"}),
        "audit_log": _append_log(
            state,
            f"replan_dag: added={added} preserved={len(preserved)} unblocked={len(affected)} valid={rev_check['valid']}",
        ),
    }


def investigate_evidence_node(state: VaidhState) -> dict[str, Any]:
    """Task 3: Balanced supporting + distinguishable contrary authority analysis & integrity checks."""
    qid = state.get("question_id", "R03")
    inv = investigate(qid, use_live_gemini=bool(state.get("use_live_gemini")))
    ev = run_evidence_integrity_suite()
    return {
        "investigation": inv,
        "evidence_integrity": ev,
        "audit_log": _append_log(
            state,
            f"investigate_evidence: {qid} backend={inv['synthesis_backend']} quality={inv['synthesis_quality_audit']['passed']}/{inv['synthesis_quality_audit']['total']} integrity={ev['passed']}/{ev['total']}",
        ),
    }


def stage_action_node(state: VaidhState) -> dict[str, Any]:
    """Task 4: Stage AP-A-02 calendar reminder proposal from amended court notice v2 WITHOUT writing."""
    s = create_initial_state("adaptive")
    apply_documents(s, [{"document_id": "matter-a-court-notice", "version": "v1"}], "2026-04-08T15:30:00+05:30", "E05")
    apply_documents(s, [{"document_id": "matter-a-court-notice", "version": "v2"}], "2026-04-09T09:01:00+05:30", "E08")
    ap2 = next(a for a in s.approval_records if a["approval_id"] == "AP-A-02")
    return {
        "pending_approval_id": ap2["approval_id"],
        "calendar_count": len(s.calendar),
        "audit_log": _append_log(
            state,
            f"stage_action: staged {ap2['approval_id']} bound to court-notice:v2 (zero writes performed)",
        ),
    }


def human_approval_gate_node(state: VaidhState) -> dict[str, Any]:
    """Task 4: Interrupt for a human decision; permit an explicit test-only injection."""
    ap_id = state.get("pending_approval_id") or "AP-A-02"

    # This private field is used only by run_node_logic_self_test(). The production
    # graph never sets it, so normal execution must pass through LangGraph interrupt().
    if "_test_approval_decision" in state:
        decision = state["_test_approval_decision"]
    elif not LANGGRAPH_AVAILABLE:
        raise RuntimeError(f"INTERRUPT_APPROVAL: awaiting decision for {ap_id}")
    else:
        decision = interrupt(
            {
                "type": "human_approval_required",
                "approval_id": ap_id,
                "required_approver": "nisha",
                "message": "Approve creating calendar reminder for amended hearing 23 April 2026, Room 3?",
            }
        )
    return {
        "approval_decision": decision,
        "audit_log": _append_log(state, f"human_approval_gate: decision={decision}"),
    }


def commit_safe_write_node(state: VaidhState) -> dict[str, Any]:
    """Task 4: Re-verify approver RBAC, source-version freshness, and idempotency before writing."""
    ds = get_dataset()
    decision = state.get("approval_decision") or {}
    approver_id = decision.get("approver_id", "dev")
    executor_id = decision.get("executor_id", "dev")
    approved_flag = bool(decision.get("approved", False))
    ap_id = state.get("pending_approval_id") or "AP-A-02"

    approver = ds.actors_by_id.get(approver_id)
    executor = ds.actors_by_id.get(executor_id)
    if not approver or not executor:
        return {
            "write_result": {"status": "blocked_rbac", "message": "Unknown approver or executor."},
            "audit_log": _append_log(state, "commit_safe_write: blocked unknown actor"),
        }
    if not approved_flag:
        return {
            "write_result": {"status": "rejected_by_human", "message": f"{approver['name']} declined {ap_id}."},
            "calendar_count": 0,
            "audit_log": _append_log(state, f"commit_safe_write: rejected by {approver_id}"),
        }

    s: SandboxState = create_initial_state("adaptive")
    apply_documents(s, [{"document_id": "matter-a-court-notice", "version": "v1"}], "2026-04-08T15:30:00+05:30", "E05")
    apply_documents(s, [{"document_id": "matter-a-court-notice", "version": "v2"}], "2026-04-09T09:01:00+05:30", "E08")
    ap2 = next(a for a in s.approval_records if a["approval_id"] == ap_id)

    gr = grant_approval(s, approver, ap2)
    if not gr["ok"]:
        return {
            "write_result": {"status": "blocked_rbac", "message": gr["message"]},
            "calendar_count": len(s.calendar),
            "audit_log": _append_log(state, f"commit_safe_write: approval denied ({gr['message']})"),
        }

    # Verify idempotency by replaying the same delivery_id
    res1 = execute_approved_action(s, executor, ap_id, "LG-DELIVERY-01")
    res2 = execute_approved_action(s, executor, ap_id, "LG-DELIVERY-01")
    return {
        "write_result": {"first_attempt": res1, "duplicate_retry": res2},
        "calendar_count": len(s.calendar),
        "audit_log": _append_log(
            state,
            f"commit_safe_write: first={res1['status']} retry={res2['status']} calendar_count={len(s.calendar)}",
        ),
    }


# ---------------------------------------------------------------------------
# Conditional Routers
# ---------------------------------------------------------------------------


def route_after_plan(state: VaidhState) -> Literal["clarify", "execute_wave"]:
    if state.get("clarification_question"):
        return "clarify"
    return "execute_wave"


def route_after_execute(state: VaidhState) -> Literal["replan_dag", "investigate_evidence"]:
    failed = state.get("failed_task_ids") or []
    replans = state.get("replan_records") or []
    if failed and len(replans) < 1:
        return "replan_dag"
    return "investigate_evidence"


def route_after_stage(state: VaidhState) -> Literal["human_approval_gate", "__end__"]:
    if state.get("propose_write"):
        return "human_approval_gate"
    return END


# ---------------------------------------------------------------------------
# Real LangGraph Builder (StateGraph + Checkpointer)
# ---------------------------------------------------------------------------


def build_vaidh_graph(db_path: str | None = None):
    """Compile and return the real LangGraph StateGraph with MemorySaver or SqliteSaver."""
    if not LANGGRAPH_AVAILABLE:
        raise RuntimeError(
            "LangGraph is not installed in this Python environment. "
            "Install it locally with: pip install -r python_vaidh/requirements.txt"
        )

    builder = StateGraph(VaidhState)
    builder.add_node("load_memory_rbac", load_memory_rbac_node)
    builder.add_node("plan_dag", plan_dag_node)
    builder.add_node("clarify", clarify_node)
    builder.add_node("execute_wave", execute_wave_node)
    builder.add_node("replan_dag", replan_dag_node)
    builder.add_node("investigate_evidence", investigate_evidence_node)
    builder.add_node("stage_action", stage_action_node)
    builder.add_node("human_approval_gate", human_approval_gate_node)
    builder.add_node("commit_safe_write", commit_safe_write_node)

    builder.add_edge(START, "load_memory_rbac")
    builder.add_edge("load_memory_rbac", "plan_dag")
    builder.add_conditional_edges("plan_dag", route_after_plan, {"clarify": "clarify", "execute_wave": "execute_wave"})
    builder.add_edge("clarify", "execute_wave")
    builder.add_conditional_edges(
        "execute_wave",
        route_after_execute,
        {"replan_dag": "replan_dag", "investigate_evidence": "investigate_evidence"},
    )
    builder.add_edge("replan_dag", "execute_wave")
    builder.add_edge("investigate_evidence", "stage_action")
    builder.add_conditional_edges(
        "stage_action",
        route_after_stage,
        {"human_approval_gate": "human_approval_gate", END: END},
    )
    builder.add_edge("human_approval_gate", "commit_safe_write")
    builder.add_edge("commit_safe_write", END)

    if db_path and SqliteSaver is not None:
        Path(db_path).parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(db_path, check_same_thread=False)
        checkpointer = SqliteSaver(conn)
    else:
        checkpointer = MemorySaver()

    return builder.compile(checkpointer=checkpointer)


def run_node_logic_self_test() -> dict[str, Any]:
    """Verify every LangGraph node and conditional router directly in Python 3.11.

    Note: This explicitly reports `langgraph_installed` so we never claim the
    LangGraph runtime executed when running inside a container without pip/langgraph.
    """

    def _merge(state: VaidhState, patch: dict[str, Any]) -> VaidhState:
        merged = dict(state)
        for k, v in patch.items():
            if k == "audit_log":
                merged[k] = list(state.get("audit_log") or []) + list(v)
            else:
                merged[k] = v
        return merged  # type: ignore[return-value]

    # Flow A: Task 1 failure -> adaptive replan -> fallback -> Task 3 R03
    s: VaidhState = {
        "request_id": "S01",
        "actor_id": "nisha",
        "question_id": "R03",
        "scenario": "high",
        "inject_failure": True,
        "propose_write": False,
        "use_live_gemini": False,
    }
    s = _merge(s, load_memory_rbac_node(s))
    s = _merge(s, plan_dag_node(s))
    assert route_after_plan(s) == "execute_wave"
    s = _merge(s, execute_wave_node(s))
    assert route_after_execute(s) == "replan_dag"
    s = _merge(s, replan_dag_node(s))
    s = _merge(s, execute_wave_node(s))
    assert route_after_execute(s) == "investigate_evidence"
    s = _merge(s, investigate_evidence_node(s))
    s = _merge(s, stage_action_node(s))
    assert route_after_stage(s) == END

    flow_a_ok = (
        s["dag_valid"]
        and len(s["replan_records"]) == 1
        and "S01-T3-FB" in s["completed_task_ids"]
        and "S01-T7" in s["completed_task_ids"]
        and s["evidence_integrity"]["passed"] == 5
    )

    # Flow B: Clarification pause -> resume preserving completed tasks
    sb: VaidhState = {
        "request_id": "S01",
        "actor_id": "nisha",
        "scenario": "low",
        "missing_essential_info": "signed engagement letter date",
        "completed_task_ids": ["S01-T1"],
    }
    sb = _merge(sb, plan_dag_node(sb))
    assert route_after_plan(sb) == "clarify"
    # Test the routing/pause condition without calling interrupt() outside a graph run.
    paused = route_after_plan(sb) == "clarify"
    sb["clarification_response"] = "Engagement signed on 2 April 2026."
    sb = _merge(sb, clarify_node(sb))
    sb = _merge(sb, execute_wave_node(sb))
    flow_b_ok = paused and "S01-T1" in sb["completed_task_ids"] and len(sb["completed_task_ids"]) == 5

    # Flow C: Human approval gate -> non-approver rejected -> Nisha approved -> idempotent commit
    sc: VaidhState = {"propose_write": True}
    sc = _merge(sc, stage_action_node(sc))
    assert route_after_stage(sc) == "human_approval_gate"
    sc_deny = _merge(
        sc,
        human_approval_gate_node({**sc, "_test_approval_decision": {"approved": True, "approver_id": "dev", "executor_id": "dev"}}),
    )
    sc_deny = _merge(sc_deny, commit_safe_write_node(sc_deny))

    sc_ok = _merge(
        sc,
        human_approval_gate_node({**sc, "_test_approval_decision": {"approved": True, "approver_id": "nisha", "executor_id": "dev"}}),
    )
    sc_ok = _merge(sc_ok, commit_safe_write_node(sc_ok))
    flow_c_ok = (
        sc_deny["write_result"]["status"] == "blocked_rbac"
        and sc_deny["calendar_count"] == 0
        and sc_ok["write_result"]["first_attempt"]["status"] == "committed"
        and sc_ok["write_result"]["duplicate_retry"]["status"] == "reconciled_duplicate"
        and sc_ok["calendar_count"] == 1
    )

    return {
        "langgraph_installed": LANGGRAPH_AVAILABLE,
        "sqlite_checkpointer_installed": SqliteSaver is not None,
        "flow_a_replan_and_investigate": flow_a_ok,
        "flow_b_clarify_pause_resume": flow_b_ok,
        "flow_c_human_approval_idempotent": flow_c_ok,
        "all_passed": flow_a_ok and flow_b_ok and flow_c_ok,
        "audit_sample": s["audit_log"],
    }