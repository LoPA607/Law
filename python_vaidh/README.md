# VAIDH — Python + LangGraph Project (`python_vaidh/`)

Complete standalone **Python 3.11+ & LangGraph** implementation of **Mehta & Rao Legal (Tasks 1–5)** reading directly from `../data/` (230 Supreme Court judgments, story documents, events, `R01–R03`, `C01–C12`).

> **Why the AI Studio live preview stays on Node.js/Vite:** The hosted AI Studio container serves port 3000 with Vite/Node.js and does not include `pip` or `langgraph`. Everything inside `python_vaidh/` is a complete, installable Python + LangGraph project you can download and run locally as a standalone system.

## Quick start (local Python + LangGraph)

```bash
cd python_vaidh
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env  # add your GEMINI_API_KEY
```

### 1. Run the LangGraph workflow (Flows A, B, and C)

```bash
python3 run_langgraph.py --live
```

- **Flow A (Adaptive Replanning + Investigation):** `load_memory_rbac` → `plan_dag` → `execute_wave` (fault on `S01-T3`) → conditional edge → `replan_dag` (inserts `S01-T3-FB`, preserves completed nodes) → `execute_wave` → `investigate_evidence` (`R03` with labeled Matter A docs + precedents + 5-check `synthesis_quality_audit`).
- **Flow B (Clarification Pause/Resume):** `plan_dag` detects missing essential info → `clarify` calls real `langgraph.types.interrupt()` → resumes via `Command(resume=...)` without rerunning completed `S01-T1`.
- **Flow C (Human Approval Gate):** `stage_action` prepares `AP-A-02` → `human_approval_gate` pauses via `interrupt()` → `commit_safe_write` verifies Nisha approval RBAC, source-version freshness (`court-notice:v2`), and idempotent write deduplication.

Cross-session persistence uses `SqliteSaver` when `langgraph-checkpoint-sqlite` is installed (`VAIDH_CHECKPOINT_DB`), falling back to `MemorySaver`.

### 2. Run the full Tasks 1–5 benchmark & evaluation suite

```bash
python3 run_all.py --live
```

Writes JSON snapshots to `../data/.experiments/python/`.

### 3. Run the FastAPI server

```bash
uvicorn api:app --reload --port 8000
```

Key endpoints:
- `GET /api/health`
- `GET /api/graph/status`
- `POST /api/graph/run`
- `POST /api/graph/resume`
- `GET /api/library/search?q=...`
- `POST /api/task1/compare`, `/api/task2/compare`, `/api/task3/investigate`, `/api/task3/evidence-tests`, `/api/task4/compare`, `/api/task5/evaluate`

## Project Layout
- `pyproject.toml` — Standard installable Python package metadata
- `requirements.txt` — `langgraph`, `langgraph-checkpoint-sqlite`, `google-genai`, `fastapi`, `uvicorn`
- `vaidh/langgraph_workflow.py` — Compiled `StateGraph` with `interrupt()`, `Command`, conditional replanning, and SQLite/Memory checkpointer
- `vaidh/data_loader.py` — Dataset loader, keyword search, exact Unicode passage slicing
- `vaidh/gemini_client.py` — `google-genai` SDK wrapper with stdlib REST fallback (`gemini-3.5-flash-lite`)
- `vaidh/policy_engine.py` — RBAC, staleness invalidation, Nisha-only approvals, idempotent writes
- `vaidh/task1_orchestrator.py` — Kahn topological sort, cycle detection, concurrent waves, adaptive replanning
- `vaidh/task2_memory.py` — Disk-backed persistent memory, RBAC filtering, cross-matter lesson transfer
- `vaidh/task3_investigation.py` — Labeled Matter A + precedent synthesis, 5-check `synthesis_quality_audit`, `EV-DUP-01..EV-NOT-01`
- `vaidh/task4_proactive.py` — `E02`/`E05`/`E08` window comparison and `SAFE-01..SAFE-05`
- `vaidh/task5_evaluation.py` — Measured Ablation A–D (`unsafe_non_deployable` audit on D) and Dev-only iterative prompt auto-revision loop
