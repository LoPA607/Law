from __future__ import annotations

import time
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from typing import Any


def validate_dag(tasks: list[dict[str, Any]]) -> dict[str, Any]:
    ids = {t["id"] for t in tasks}
    missing_deps: list[str] = []
    in_degree = {t["id"]: 0 for t in tasks}
    adj: dict[str, list[str]] = {t["id"]: [] for t in tasks}

    for t in tasks:
        for dep in t["dependencies"]:
            if dep not in ids:
                missing_deps.append(f"{t['id']}->{dep}")
            else:
                adj[dep].append(t["id"])
                in_degree[t["id"]] += 1

    queue = deque([tid for tid, deg in in_degree.items() if deg == 0])
    order: list[str] = []
    while queue:
        curr = queue.popleft()
        order.append(curr)
        for nxt in adj[curr]:
            in_degree[nxt] -= 1
            if in_degree[nxt] == 0:
                queue.append(nxt)

    has_cycle = len(order) < len(tasks)
    cycle_nodes = [t["id"] for t in tasks if t["id"] not in order] if has_cycle else []
    return {
        "valid": len(missing_deps) == 0 and not has_cycle,
        "missing_deps": missing_deps,
        "has_cycle": has_cycle,
        "cycle_nodes": cycle_nodes,
        "order": order,
    }


def build_scenario_tasks(scenario: str, request_id: str) -> list[dict[str, Any]]:
    if request_id == "S02":
        return [
            {"id": "S02-T1", "title": "Load response v2 & meeting v2 bundle", "capability": "retrieval", "dependencies": [], "status": "pending", "attempts": 0},
            {"id": "S02-T2", "title": "Retrieve prior S01 brief (preserved)", "capability": "retrieval", "dependencies": [], "status": "pending", "attempts": 0, "preserved": True},
            {"id": "S02-T3", "title": "Diff response v1 vs response v2", "capability": "analysis", "dependencies": ["S02-T1", "S02-T2"], "status": "pending", "attempts": 0},
            {"id": "S02-T4", "title": "Cross-check meeting v2 statements", "capability": "verification", "dependencies": ["S02-T1"], "status": "pending", "attempts": 0, "optional_if_missing": True},
            {"id": "S02-T5", "title": "Update legal authorities & contrary check", "capability": "research", "dependencies": ["S02-T3"], "status": "pending", "attempts": 0},
            {"id": "S02-T6", "title": "Compile updated comparison brief", "capability": "synthesis", "dependencies": ["S02-T3", "S02-T4", "S02-T5"], "status": "pending", "attempts": 0},
        ]
    if scenario == "low":
        return [
            {"id": f"{request_id}-T1", "title": "Extract invoice & contract metadata", "capability": "retrieval", "dependencies": [], "status": "pending", "attempts": 0},
            {"id": f"{request_id}-T2", "title": "Check client document checklist", "capability": "verification", "dependencies": [], "status": "pending", "attempts": 0},
            {"id": f"{request_id}-T3", "title": "Search SC judgments on no-dues", "capability": "research", "dependencies": [], "status": "pending", "attempts": 0},
            {"id": f"{request_id}-T4", "title": "Verify active actor RBAC scope", "capability": "verification", "dependencies": [], "status": "pending", "attempts": 0},
            {"id": f"{request_id}-T5", "title": "Compile concise matter summary", "capability": "synthesis", "dependencies": [f"{request_id}-T1", f"{request_id}-T2", f"{request_id}-T3", f"{request_id}-T4"], "status": "pending", "attempts": 0},
        ]
    return [
        {"id": f"{request_id}-T1", "title": "Retrieve petition v1 & matter scope", "capability": "retrieval", "dependencies": [], "status": "pending", "attempts": 0},
        {"id": f"{request_id}-T2", "title": "Check RBAC & confidential notes", "capability": "verification", "dependencies": [], "status": "pending", "attempts": 0},
        {"id": f"{request_id}-T3", "title": "Primary bank-statement feed lookup", "capability": "retrieval", "dependencies": [], "status": "pending", "attempts": 0},
        {"id": f"{request_id}-T4", "title": "Compare response v2 assertions vs v1", "capability": "analysis", "dependencies": [f"{request_id}-T1"], "status": "pending", "attempts": 0},
        {"id": f"{request_id}-T5", "title": "Extract verified payment timeline", "capability": "analysis", "dependencies": [f"{request_id}-T3"], "status": "pending", "attempts": 0},
        {"id": f"{request_id}-T6", "title": "Balanced SC authority retrieval", "capability": "research", "dependencies": [f"{request_id}-T4"], "status": "pending", "attempts": 0},
        {"id": f"{request_id}-T7", "title": "Synthesise final review brief", "capability": "synthesis", "dependencies": [f"{request_id}-T2", f"{request_id}-T5", f"{request_id}-T6"], "status": "pending", "attempts": 0},
    ]


def _run_task_step(task: dict[str, Any], inject_failure: bool) -> dict[str, Any]:
    t0 = time.perf_counter()
    time.sleep(0.01)
    task["attempts"] += 1
    if inject_failure and task["id"].endswith("-T3") and not task["id"].endswith("-FB"):
        task["status"] = "failed"
        task["error"] = "Simulated bank-statement feed timeout."
    else:
        task["status"] = "completed"
        task["output"] = f"Completed {task['id']} ({task['capability']})."
    task["duration_ms"] = max(1, int((time.perf_counter() - t0) * 1000))
    return task


def run_orchestration(
    strategy: str = "S4",
    scenario: str = "high",
    request_id: str = "S01",
    inject_failure: bool = True,
    max_concurrency: int = 3,
) -> dict[str, Any]:
    tasks = build_scenario_tasks(scenario, request_id)
    validation = validate_dag(tasks)
    replans: list[dict[str, Any]] = []
    t0 = time.perf_counter()
    wave = 0
    llm_calls = 1 if strategy == "S1" else 2
    tokens_est = len(tasks) * (220 if strategy == "S1" else 140)
    dep_violations = 0
    recovered = 0
    failed_once = False

    if strategy == "S1":
        # Single-agent baseline: executes sequentially inside one monolithic call; loses partial credit on unrecovered fault
        for t in tasks:
            wave += 1
            t["wave"] = wave
            _run_task_step(t, inject_failure=inject_failure)
            if t["status"] == "failed":
                failed_once = True
    elif strategy == "S2":
        # Fixed sequential multi-agent workflow
        for t in tasks:
            if any(next((x for x in tasks if x["id"] == d), {}).get("status") in ("failed", "blocked") for d in t["dependencies"]):
                t["status"] = "blocked"
                continue
            wave += 1
            t["wave"] = wave
            _run_task_step(t, inject_failure=inject_failure)
            llm_calls += 1
            if t["status"] == "failed":
                failed_once = True
    else:
        # S3 (dependency-aware parallel) or S4 (adaptive replanning + fallback + transitive unblocking)
        with ThreadPoolExecutor(max_workers=max_concurrency) as pool:
            while True:
                task_map = {t["id"]: t for t in tasks}
                ready = [
                    t
                    for t in tasks
                    if t["status"] == "pending"
                    and all(task_map[d]["status"] == "completed" for d in t["dependencies"] if d in task_map)
                ]
                if not ready:
                    break
                wave += 1
                batch = ready[:max_concurrency]
                for t in batch:
                    t["wave"] = wave
                    t["status"] = "running"
                list(pool.map(lambda item: _run_task_step(item, inject_failure=inject_failure), batch))
                llm_calls += len(batch)

                failed_now = [t for t in batch if t["status"] == "failed"]
                if failed_now:
                    failed_once = True
                    # Mark direct + transitive dependents blocked
                    changed = True
                    while changed:
                        changed = False
                        for t in tasks:
                            if t["status"] == "pending" and any(
                                task_map[d]["status"] in ("failed", "blocked") for d in t["dependencies"] if d in task_map
                            ):
                                t["status"] = "blocked"
                                changed = True

                    if strategy == "S4":
                        for ft in failed_now:
                            fb_id = f"{ft['id']}-FB"
                            if fb_id in task_map:
                                continue
                            affected = [t["id"] for t in tasks if t["status"] == "blocked"]
                            preserved = [t["id"] for t in tasks if t["status"] == "completed"]
                            fb = {
                                "id": fb_id,
                                "title": f"Fallback evidence-gap handler for {ft['id']}",
                                "capability": "verification",
                                "dependencies": [],
                                "status": "completed",
                                "attempts": 1,
                                "wave": wave,
                                "output": "Recorded missing bank transfer proof as unresolved gap instead of blocking brief.",
                            }
                            tasks.append(fb)
                            task_map[fb_id] = fb
                            for t in tasks:
                                if ft["id"] in t["dependencies"]:
                                    t["dependencies"] = [fb_id if d == ft["id"] else d for d in t["dependencies"]]
                            # Transitively unblock downstream tasks
                            unblocked = True
                            while unblocked:
                                unblocked = False
                                for t in tasks:
                                    if t["status"] == "blocked" and all(
                                        task_map[d]["status"] != "failed" and task_map[d]["status"] != "blocked"
                                        for d in t["dependencies"]
                                        if d in task_map
                                    ):
                                        t["status"] = "pending"
                                        unblocked = True
                            rev_valid = validate_dag(tasks)["valid"]
                            replans.append(
                                {
                                    "timestamp": datetime.now(timezone.utc).isoformat(),
                                    "reason": f"{ft['id']} failed; inserted fallback {fb_id} and rewired dependents.",
                                    "affected_task_ids": affected,
                                    "preserved_task_ids": preserved,
                                    "added_task_ids": [fb_id],
                                    "revised_dag_valid": rev_valid,
                                }
                            )
                            recovered += 1

    task_map = {t["id"]: t for t in tasks}
    orig_tasks = [t for t in tasks if not t["id"].endswith("-FB")]
    completed_orig = sum(
        1
        for t in orig_tasks
        if t["status"] == "completed"
        or (t["status"] == "failed" and task_map.get(f"{t['id']}-FB", {}).get("status") == "completed")
    )
    completion_rate = round((completed_orig / len(orig_tasks)) * 100) if orig_tasks else 0
    recovery_rate = 100 if (not failed_once or (strategy == "S4" and recovered > 0 and completion_rate == 100)) else 0

    return {
        "request_id": request_id,
        "strategy": strategy,
        "scenario": scenario,
        "dag_valid": validation["valid"],
        "has_cycle": validation["has_cycle"],
        "completion_rate": completion_rate,
        "parallel_waves": wave,
        "llm_calls": llm_calls,
        "tokens_estimated": tokens_est,
        "replans": len(replans),
        "dependency_violations": dep_violations,
        "failure_recovery_rate": recovery_rate,
        "execution_ms": max(1, int((time.perf_counter() - t0) * 1000)),
        "tasks": tasks,
        "replan_records": replans,
    }


def run_strategy_comparison() -> dict[str, Any]:
    rows: list[dict[str, Any]] = []
    for scenario, label, inject in [
        ("low", "Low Complexity (Independent)", False),
        ("high", "High Complexity (Dependent + Fault)", True),
    ]:
        for strat in ("S1", "S2", "S3", "S4"):
            res = run_orchestration(strategy=strat, scenario=scenario, request_id="S01", inject_failure=inject)
            rows.append(
                {
                    "scenario": label,
                    "strategy": strat,
                    "completion_rate": res["completion_rate"],
                    "parallel_waves": res["parallel_waves"],
                    "llm_calls": res["llm_calls"],
                    "replans": res["replans"],
                    "failure_recovery_rate": res["failure_recovery_rate"],
                    "execution_ms": res["execution_ms"],
                }
            )
    return {"run_at": datetime.now(timezone.utc).isoformat(), "rows": rows}
