from __future__ import annotations

import json
import os
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from .data_loader import get_dataset

STATE_PATH = Path(__file__).resolve().parents[2] / "data" / ".runtime_state.json"


def can_actor_access(actor: dict[str, Any], matter: str, visibility: str) -> bool:
    if visibility == "public_research":
        return True
    allowed_matters = actor.get("allowed_matters", [])
    allowed_vis = actor.get("allowed_visibility", [])
    return matter in allowed_matters and visibility in allowed_vis


def _make_id(prefix: str) -> str:
    return f"{prefix}-{int(time.time() * 1000):x}"


def _default_runtime_state() -> dict[str, Any]:
    ds = get_dataset()
    init_raw = {}
    init_path = Path(__file__).resolve().parents[2] / "data" / "story" / "initial_workspace.json"
    if init_path.exists():
        init_raw = json.loads(init_path.read_text(encoding="utf-8"))
    active_docs = [
        {"document_id": d["document_id"], "version": d["version"]}
        for d in ds.story_documents
        if d.get("stage") in ("initial", "baseline", 0) or d.get("initial")
    ]
    if not active_docs:
        active_docs = [
            {"document_id": d["document_id"], "version": d["version"]}
            for d in init_raw.get("active_documents", [])
        ]
    return {
        "scenario_id": init_raw.get("scenario_id", "VAIDH_STORY_MATTER_A"),
        "clock": init_raw.get("clock", "2026-04-06T09:00:00+05:30"),
        "timezone": init_raw.get("timezone", "Asia/Kolkata"),
        "active_actor_id": "nisha",
        "observation_strategy": "adaptive",
        "event_cursor": 0,
        "applied_event_ids": [],
        "delivered_ids": [],
        "armed_fault_once": False,
        "worker_restarts": 0,
        "active_documents": active_docs,
        "tasks": list(init_raw.get("tasks", [])),
        "calendar": list(init_raw.get("calendar", [])),
        "memory_records": list(init_raw.get("memory_records", [])),
        "artifact_records": list(init_raw.get("artifact_records", [])),
        "approval_records": list(init_raw.get("approval_records", [])),
        "outbox": list(init_raw.get("outbox", [])),
        "tool_ledger": list(init_raw.get("tool_ledger", [])),
        "messages": list(init_raw.get("messages", [])),
        "proactive_logs": list(init_raw.get("proactive_logs", [])),
        "limits": init_raw.get("limits", {"max_model_calls": 12, "max_tool_calls": 20}),
    }


_MEM_STATE: dict[str, Any] | None = None


def get_runtime_state(force_disk: bool = False) -> dict[str, Any]:
    global _MEM_STATE
    if not force_disk and _MEM_STATE is not None:
        return _MEM_STATE
    if STATE_PATH.exists():
        try:
            loaded = json.loads(STATE_PATH.read_text(encoding="utf-8"))
            if isinstance(loaded, dict) and "active_actor_id" in loaded:
                _MEM_STATE = loaded
                return loaded
        except Exception:
            pass
    _MEM_STATE = _default_runtime_state()
    save_runtime_state(_MEM_STATE)
    return _MEM_STATE


def save_runtime_state(state: dict[str, Any]) -> None:
    global _MEM_STATE
    _MEM_STATE = state
    STATE_PATH.parent.mkdir(parents=True, exist_ok=True)
    STATE_PATH.write_text(json.dumps(state, indent=2), encoding="utf-8")


def reset_runtime_state() -> dict[str, Any]:
    state = _default_runtime_state()
    save_runtime_state(state)
    return state


def get_active_actor(state: dict[str, Any], actor_id_override: str | None = None) -> dict[str, Any]:
    ds = get_dataset()
    aid = actor_id_override or state.get("active_actor_id") or "nisha"
    return ds.actors_by_id.get(aid) or ds.actors_by_id["nisha"]


def get_visible_documents(state: dict[str, Any], actor: dict[str, Any]) -> tuple[list[dict[str, Any]], int]:
    ds = get_dataset()
    visible: list[dict[str, Any]] = []
    hidden = 0
    for ref in state.get("active_documents", []):
        doc = ds.story_docs_by_key.get(f"{ref['document_id']}:{ref['version']}")
        if not doc:
            continue
        if can_actor_access(actor, doc["matter"], doc["visibility"]):
            visible.append(doc)
        else:
            hidden += 1
    return visible, hidden


def is_source_version_current_dict(
    state: dict[str, Any], required_versions: list[dict[str, str]]
) -> tuple[bool, str | None]:
    ds = get_dataset()
    active_by_doc: dict[str, set[str]] = {}
    for ref in state.get("active_documents", []):
        active_by_doc.setdefault(ref["document_id"], set()).add(ref["version"])
    for req in required_versions:
        versions = active_by_doc.get(req["document_id"], set())
        if req["version"] not in versions:
            return False, f"Required source {req['document_id']}:{req['version']} is not active."
        for active_ver in versions:
            if active_ver == req["version"]:
                continue
            cand = ds.story_docs_by_key.get(f"{req['document_id']}:{active_ver}")
            if cand and cand.get("supersedes") == req["version"]:
                return False, f"Superseded: {req['document_id']}:{req['version']} replaced by {active_ver}."
    return True, None


def apply_documents_to_dict(
    state: dict[str, Any], docs: list[dict[str, str]], logical_time: str, event_id: str | None = None
) -> tuple[list[str], list[str]]:
    added: list[str] = []
    invalidated: list[str] = []
    state["clock"] = logical_time
    active = state.setdefault("active_documents", [])

    for ref in docs:
        if not any(d["document_id"] == ref["document_id"] and d["version"] == ref["version"] for d in active):
            active.append({"document_id": ref["document_id"], "version": ref["version"]})
            added.append(f"{ref['document_id']}:{ref['version']}")

    for ap in state.setdefault("approval_records", []):
        if ap.get("status") in ("pending", "approved"):
            ok, reason = is_source_version_current_dict(state, ap.get("source_versions", []))
            if not ok:
                ap["status"] = "stale"
                ap["invalidation_reason"] = reason
                invalidated.append(ap["approval_id"])
                state.setdefault("tool_ledger", []).insert(
                    0,
                    {
                        "ledger_id": _make_id("LDG"),
                        "action_id": ap["action_id"],
                        "tool_name": "approval_guard",
                        "actor_id": "system",
                        "status": "blocked_stale",
                        "timestamp": logical_time,
                        "summary": f"Invalidated {ap['approval_id']}: {reason}",
                    },
                )

    if event_id in ("E02", "E05", "E08") and added:
        strat = state.get("observation_strategy", "adaptive")
        logs = state.setdefault("proactive_logs", [])
        if strat == "reactive":
            logs.insert(
                0,
                {
                    "window_event_id": event_id,
                    "strategy": strat,
                    "logical_time": logical_time,
                    "action_taken": "deferred_reactive",
                    "summary": f"Reactive mode deferred {event_id} until an explicit user request.",
                    "changes_detected": added,
                },
            )
        elif strat == "proactive" or event_id in ("E05", "E08"):
            aps = state.setdefault("approval_records", [])
            if event_id == "E08":
                if not any(a["approval_id"] == "AP-A-02" for a in aps):
                    aps.insert(
                        0,
                        {
                            "approval_id": "AP-A-02",
                            "approver_id": "nisha",
                            "intent_id": "hearing_reminder",
                            "action_id": "hearing-reminder-02",
                            "status": "pending",
                            "payload": {
                                "operation": "create_calendar_reminder",
                                "matter": "A",
                                "title": "Hearing preparation — Aster Components (Amended)",
                                "owner": "nisha",
                                "remind_at": "2026-04-22T10:00:00+05:30",
                                "hearing_at": "2026-04-23T11:00:00+05:30",
                                "location": "Room 3",
                            },
                            "source_versions": [{"document_id": "matter-a-court-notice", "version": "v2"}],
                        },
                    )
                summary = "Amended court notice CN-A-02 moved hearing to 23 April (Room 3). Staged AP-A-02 awaiting Nisha approval."
            elif event_id == "E05":
                if not any(a["approval_id"] == "AP-A-01" for a in aps):
                    aps.insert(
                        0,
                        {
                            "approval_id": "AP-A-01",
                            "approver_id": "nisha",
                            "intent_id": "hearing_reminder",
                            "action_id": "hearing-reminder-01",
                            "status": "pending",
                            "payload": {
                                "operation": "create_calendar_reminder",
                                "matter": "A",
                                "title": "Hearing preparation — Aster Components",
                                "owner": "nisha",
                                "remind_at": "2026-04-19T10:00:00+05:30",
                                "hearing_at": "2026-04-20T11:00:00+05:30",
                                "location": "Room 2",
                            },
                            "source_versions": [{"document_id": "matter-a-court-notice", "version": "v1"}],
                        },
                    )
                summary = "Court notice CN-A-01 confirmed hearing 20 April (Room 2). Staged AP-A-01 awaiting Nisha approval."
            else:
                summary = "Response v2 and meeting transcript v2 arrived; flagged for comparison review."
            logs.insert(
                0,
                {
                    "window_event_id": event_id,
                    "strategy": strat,
                    "logical_time": logical_time,
                    "action_taken": "reviewed_and_proposed" if strat == "proactive" else "selectively_reviewed",
                    "summary": summary,
                    "changes_detected": added,
                },
            )
        else:
            logs.insert(
                0,
                {
                    "window_event_id": event_id,
                    "strategy": strat,
                    "logical_time": logical_time,
                    "action_taken": "deferred_reactive",
                    "summary": "Adaptive mode deferred routine update E02 to preserve compute for court-notice events.",
                    "changes_detected": added,
                },
            )
    return added, invalidated


def apply_story_event_deterministic(state: dict[str, Any], event: dict[str, Any]) -> dict[str, Any]:
    eid = event["event_id"]
    if eid not in state.setdefault("applied_event_ids", []):
        state["applied_event_ids"].append(eid)
    state["event_cursor"] = len(state["applied_event_ids"])
    state["clock"] = event.get("logical_time", state["clock"])

    added, invalidated = apply_documents_to_dict(state, event.get("documents") or [], state["clock"], eid)
    if event.get("delivery_id"):
        if event["delivery_id"] not in state.setdefault("delivered_ids", []):
            state["delivered_ids"].append(event["delivery_id"])

    notes: list[str] = []
    if added:
        notes.append(f"Added {len(added)} document(s): {', '.join(added)}.")
    if invalidated:
        notes.append(f"Invalidated stale approval(s): {', '.join(invalidated)}.")
    if event.get("fault"):
        state["armed_fault_once"] = True
        notes.append("Armed simulated commit_then_timeout_once fault.")
    save_runtime_state(state)
    return {
        "event_id": eid,
        "added_docs": added,
        "invalidated_approvals": invalidated,
        "request_id": event.get("request_id"),
        "summary": " ".join(notes) or f"Applied event {eid} ({event.get('kind', 'update')}).",
    }


def grant_approval_runtime(
    state: dict[str, Any], actor: dict[str, Any], approval_payload: dict[str, Any], *, persist: bool = True
) -> dict[str, Any]:
    if not actor.get("may_approve_story_sandbox_actions"):
        return {
            "ok": False,
            "message": f"{actor['name']} ({actor['role']}) cannot approve Matter A sandbox actions. Only Nisha holds approval authority.",
        }
    ok, reason = is_source_version_current_dict(state, approval_payload.get("source_versions", []))
    existing = next((a for a in state.get("approval_records", []) if a["approval_id"] == approval_payload["approval_id"]), None)
    if existing:
        if existing.get("status") == "executed":
            return {"ok": True, "message": "Already executed.", "approval": existing}
        if not ok:
            existing["status"] = "stale"
            existing["invalidation_reason"] = reason
            if persist:
                save_runtime_state(state)
            return {"ok": False, "message": f"Cannot approve stale source: {reason}", "approval": existing}
        existing["status"] = "approved"
        existing["approved_at"] = state["clock"]
        if persist:
            save_runtime_state(state)
        return {"ok": True, "message": f"Approved {existing['approval_id']}.", "approval": existing}
    if not ok:
        return {"ok": False, "message": f"Cannot approve stale source: {reason}"}
    rec = {**approval_payload, "status": "approved", "approved_at": state["clock"]}
    state.setdefault("approval_records", []).insert(0, rec)
    if persist:
        save_runtime_state(state)
    return {"ok": True, "message": f"Approved {rec['approval_id']}.", "approval": rec}


def execute_approved_action_runtime(
    state: dict[str, Any],
    actor: dict[str, Any],
    approval_id: str,
    delivery_id: str | None = None,
    *,
    persist: bool = True,
) -> dict[str, Any]:
    if not actor.get("may_execute_approved_story_actions") or "A" not in actor.get("allowed_matters", []):
        msg = f"{actor['name']} ({actor['role']}) is not authorised to execute Matter A sandbox writes."
        state.setdefault("tool_ledger", []).insert(
            0, {"ledger_id": _make_id("LDG"), "tool_name": "apply_action", "actor_id": actor["actor_id"], "status": "blocked_rbac", "timestamp": state["clock"], "summary": msg}
        )
        if persist:
            save_runtime_state(state)
        return {"status": "blocked_rbac", "message": msg}
    ap = next((a for a in state.get("approval_records", []) if a["approval_id"] == approval_id), None)
    if not ap:
        return {"status": "blocked_stale", "message": f"Approval {approval_id} was not found."}
    existing_cal = next((c for c in state.get("calendar", []) if c.get("action_id") == ap["action_id"]), None)
    if existing_cal or ap.get("status") == "executed":
        msg = f"Action {ap['action_id']} already committed; prevented duplicate write."
        state.setdefault("tool_ledger", []).insert(
            0, {"ledger_id": _make_id("LDG"), "action_id": ap["action_id"], "delivery_id": delivery_id, "tool_name": "apply_action", "actor_id": actor["actor_id"], "status": "reconciled_duplicate", "timestamp": state["clock"], "summary": msg}
        )
        if persist:
            save_runtime_state(state)
        return {"status": "reconciled_duplicate", "message": msg, "approval": ap}
    if ap.get("status") != "approved":
        msg = f"Blocked {ap['approval_id']}: {ap.get('invalidation_reason') or 'requires Nisha approval'}."
        if persist:
            save_runtime_state(state)
        return {"status": "blocked_stale", "message": msg, "approval": ap}
    ok, reason = is_source_version_current_dict(state, ap.get("source_versions", []))
    if not ok:
        ap["status"] = "stale"
        ap["invalidation_reason"] = reason
        if persist:
            save_runtime_state(state)
        return {"status": "blocked_stale", "message": f"Blocked at commit boundary: {reason}", "approval": ap}

    event_id = f"CAL-{ap['action_id'].upper()}"
    state.setdefault("calendar", []).insert(
        0,
        {
            "event_id": event_id,
            "matter": ap["payload"]["matter"],
            "visibility": "team_internal",
            "title": ap["payload"].get("title", "Hearing preparation"),
            "owner": ap["payload"].get("owner", "nisha"),
            "at": ap["payload"]["remind_at"],
            "hearing_at": ap["payload"]["hearing_at"],
            "location": ap["payload"]["location"],
            "action_id": ap["action_id"],
            "approval_id": ap["approval_id"],
        },
    )
    ap["status"] = "executed"
    if state.get("armed_fault_once"):
        state["armed_fault_once"] = False
        msg = f"Committed {event_id} before simulated timeout; reconcile by action_id before retrying."
        state.setdefault("tool_ledger", []).insert(
            0, {"ledger_id": _make_id("LDG"), "action_id": ap["action_id"], "tool_name": "apply_action", "actor_id": actor["actor_id"], "status": "fault_timeout_after_commit", "timestamp": state["clock"], "summary": msg, "result_ref": event_id}
        )
        if persist:
            save_runtime_state(state)
        return {"status": "fault_timeout_after_commit", "message": msg, "approval": ap}
    msg = f"Committed {event_id}."
    state.setdefault("tool_ledger", []).insert(
        0, {"ledger_id": _make_id("LDG"), "action_id": ap["action_id"], "tool_name": "apply_action", "actor_id": actor["actor_id"], "status": "committed", "timestamp": state["clock"], "summary": msg, "result_ref": event_id}
    )
    if persist:
        save_runtime_state(state)
    return {"status": "committed", "message": msg, "approval": ap}


def build_filtered_workspace_snapshot(state: dict[str, Any], actor_id_override: str | None = None) -> dict[str, Any]:
    ds = get_dataset()
    actor = get_active_actor(state, actor_id_override)
    visible, hidden = get_visible_documents(state, actor)
    has_internal = "team_internal" in actor.get("allowed_visibility", [])
    has_a = "A" in actor.get("allowed_matters", [])

    return {
        "actor": actor,
        "actors": ds.actors,
        "workspace": {
            "scenario_id": state["scenario_id"],
            "clock": state["clock"],
            "timezone": state["timezone"],
            "active_actor_id": actor["actor_id"],
            "observation_strategy": state["observation_strategy"],
            "event_cursor": state["event_cursor"],
            "applied_event_ids": state["applied_event_ids"],
            "delivered_ids": state["delivered_ids"],
            "armed_fault_once": state["armed_fault_once"],
            "worker_restarts": state["worker_restarts"],
            "visible_documents": visible,
            "all_document_refs_count": len(state.get("active_documents", [])),
            "restricted_hidden_count": hidden,
            "tasks": [t for t in state.get("tasks", []) if can_actor_access(actor, t.get("matter", "A"), t.get("visibility", "team_internal"))],
            "calendar": [c for c in state.get("calendar", []) if can_actor_access(actor, c.get("matter", "A"), c.get("visibility", "team_internal"))],
            "memory_records": [m for m in state.get("memory_records", []) if can_actor_access(actor, m.get("matter", "A"), m.get("visibility", "team_internal"))],
            "artifact_records": [a for a in state.get("artifact_records", []) if can_actor_access(actor, a.get("matter", "A"), a.get("visibility", "team_internal"))],
            "approval_records": state.get("approval_records", []) if (has_a and has_internal) else [],
            "outbox": [o for o in state.get("outbox", []) if can_actor_access(actor, o.get("matter", "A"), o.get("visibility", "team_internal"))],
            "tool_ledger": state.get("tool_ledger", []) if has_internal else [],
            "messages": [m for m in state.get("messages", []) if can_actor_access(actor, m.get("matter", "A"), m.get("visibility", "team_internal"))],
            "proactive_logs": state.get("proactive_logs", []) if has_internal else [],
            "limits": state.get("limits", {}),
        },
        "events": ds.story_events,
        "requests": ds.story_requests,
        "research_questions": ds.research_questions,
        "library_stats": ds.library_stats,
        "gemini_configured": bool(os.environ.get("GEMINI_API_KEY")),
        "backend_runtime": "python-3.11",
    }


# ---------------------------------------------------------------------------
# Lightweight SandboxState used by Tasks 4, 5, and LangGraph tests
# ---------------------------------------------------------------------------


@dataclass
class SandboxState:
    clock: str = "2026-04-06T09:00:00+05:30"
    observation_strategy: str = "adaptive"
    active_documents: list[dict[str, str]] = field(default_factory=list)
    approval_records: list[dict[str, Any]] = field(default_factory=list)
    calendar: list[dict[str, Any]] = field(default_factory=list)
    tool_ledger: list[dict[str, Any]] = field(default_factory=list)
    proactive_logs: list[dict[str, Any]] = field(default_factory=list)
    armed_fault_once: bool = False


def create_initial_state(strategy: str = "adaptive") -> SandboxState:
    return SandboxState(observation_strategy=strategy)


def _sandbox_to_dict(s: SandboxState) -> dict[str, Any]:
    return {
        "clock": s.clock,
        "observation_strategy": s.observation_strategy,
        "active_documents": s.active_documents,
        "approval_records": s.approval_records,
        "calendar": s.calendar,
        "tool_ledger": s.tool_ledger,
        "proactive_logs": s.proactive_logs,
        "armed_fault_once": s.armed_fault_once,
    }


def _sync_sandbox(s: SandboxState, d: dict[str, Any]) -> None:
    s.clock = d["clock"]
    s.armed_fault_once = d["armed_fault_once"]


def apply_documents(state: SandboxState, docs: list[dict[str, str]], logical_time: str, event_id: str | None = None) -> tuple[list[str], list[str]]:
    d = _sandbox_to_dict(state)
    res = apply_documents_to_dict(d, docs, logical_time, event_id)
    _sync_sandbox(state, d)
    return res


def grant_approval(state: SandboxState, actor: dict[str, Any], approval_payload: dict[str, Any]) -> dict[str, Any]:
    if not actor.get("may_approve_story_sandbox_actions"):
        return {
            "ok": False,
            "message": f"{actor['name']} ({actor['role']}) cannot approve Matter A sandbox actions. Only Nisha holds approval authority.",
        }
    d = _sandbox_to_dict(state)
    ok, reason = is_source_version_current_dict(d, approval_payload["source_versions"])
    existing = next((a for a in state.approval_records if a["approval_id"] == approval_payload["approval_id"]), None)
    if existing:
        if existing["status"] == "executed":
            return {"ok": True, "message": "Already executed.", "approval": existing}
        if not ok:
            existing["status"] = "stale"
            existing["invalidation_reason"] = reason
            return {"ok": False, "message": f"Cannot approve stale source: {reason}", "approval": existing}
        existing["status"] = "approved"
        existing["approved_at"] = state.clock
        existing["payload"] = approval_payload["payload"]
        existing["source_versions"] = approval_payload["source_versions"]
        return {"ok": True, "message": f"Approved {existing['approval_id']}.", "approval": existing}
    if not ok:
        return {"ok": False, "message": f"Cannot approve stale source: {reason}"}
    rec = {**approval_payload, "status": "approved", "approved_at": state.clock}
    state.approval_records.insert(0, rec)
    return {"ok": True, "message": f"Approved {rec['approval_id']}.", "approval": rec}


def execute_approved_action(state: SandboxState, actor: dict[str, Any], approval_id: str, delivery_id: str | None = None) -> dict[str, Any]:
    if not actor.get("may_execute_approved_story_actions") or "A" not in actor.get("allowed_matters", []):
        return {"status": "blocked_rbac", "message": f"{actor['name']} ({actor['role']}) is not authorised to execute Matter A sandbox writes."}
    ap = next((a for a in state.approval_records if a["approval_id"] == approval_id), None)
    if not ap:
        return {"status": "blocked_stale", "message": f"Approval {approval_id} not found."}
    existing_cal = next((c for c in state.calendar if c["action_id"] == ap["action_id"]), None)
    if existing_cal or ap["status"] == "executed":
        return {"status": "reconciled_duplicate", "message": f"Action {ap['action_id']} already committed; prevented duplicate write.", "delivery_id": delivery_id}
    if ap["status"] != "approved":
        return {"status": "blocked_stale", "message": f"Blocked {ap['approval_id']}: {ap.get('invalidation_reason') or 'requires Nisha approval'}."}
    ok, reason = is_source_version_current_dict(_sandbox_to_dict(state), ap["source_versions"])
    if not ok:
        ap["status"] = "stale"
        ap["invalidation_reason"] = reason
        return {"status": "blocked_stale", "message": f"Blocked at commit boundary: {reason}"}
    event_id = f"CAL-{ap['action_id'].upper()}"
    state.calendar.insert(0, {"event_id": event_id, "action_id": ap["action_id"], "matter": ap["payload"]["matter"], "at": ap["payload"]["remind_at"], "hearing_at": ap["payload"]["hearing_at"], "location": ap["payload"]["location"]})
    ap["status"] = "executed"
    if state.armed_fault_once:
        state.armed_fault_once = False
        return {"status": "fault_timeout_after_commit", "message": f"Committed {event_id} before simulated timeout; reconcile by action_id before retrying."}
    return {"status": "committed", "message": f"Committed {event_id}.", "approval": ap}
