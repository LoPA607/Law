# Mehta & Rao Legal — VAIDH (Tasks 1–5 Agentic Legal Workbench)

A configurable **Python 3.11 + React/Vite** legal workflow system demonstrating **Tasks 1–5** on the **Aster Components v. Horizon Assemblies (Matter A)** case study, backed by 230 Supreme Court judgments, story documents/events (`E01`–`E16`, `S01`–`S11`), research questions (`R01`–`R03`), benchmark checks (`C01`–`C12`), deterministic safety gates, and reproducible experiment exports.

---

## Key Capabilities & Measured Results

All numbers below come directly from the latest saved experiment outputs in `data/.experiments/` (deterministic reference mode unless noted otherwise; illustrative cost proxy uses `$0.0001 / 1k` estimated tokens).

### Task 1 · Adaptive DAG Orchestration (`python_vaidh/vaidh/task1_orchestrator.py`)
- Decomposes assignment requests **`S01`** (Initial brief) and **`S02`** (Update w/ `v2`) into validated dependency graphs checked via **Kahn's topological sort** (cycle detection + missing dependency checks).
- Executes ready tasks concurrently in waves (`max_concurrency = 3`). Note: `T1–T7` steps use controlled 10ms simulations to benchmark scheduling, blocking, and fault recovery reproducibly; `S02` always runs a fixed 6-task DAG regardless of the `low`/`high` selector.
- **High Complexity (`S01`, 7 tasks + simulated timeout on `S01-T3`):**

| Strategy | Completion | Recovery | Waves | Model Calls | Replans |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `S1` · Single-agent | 86% *(6/7, blind)* | 0% | 7 | 1 | 0 |
| `S2` · Fixed sequential | 57% *(4/7, blocked)* | 0% | 5 | 7 | 0 |
| `S3` · Parallel DAG | 57% *(4/7, blocked)* | 0% | 3 | 7 | 0 |
| **`S4` · Adaptive replanning** | **100%** *(7/7)* | **100%** | **4** | **9** | **1** (`S01-T3-FB`) |

- On **Low Complexity (`S01`, 5 independent tasks, no fault)**, all four strategies achieve **100%**, with `S3`/`S4` reducing waves from **5 → 3**.

### Task 2 · Memory & Context Management (`python_vaidh/vaidh/task2_memory.py`)
- Disk-backed persistent memory (`data/.experiments/py_task2_memory_store.json`) with **versioning & superseding** (`v1` retained for audit, marked `superseded` when `v2` arrives), **RBAC/matter isolation**, **clause-preserving safe compression**, **cold OS subprocess restart recall** (distinct PID read from disk), and **selective lesson transfer** (de-identified failure & success lessons applied to Farah's Matter B without copying Matter A answers).
- **Matched comparison across `R01` & `R03`:**

| Strategy | Recall | Retrieval Accuracy | Write Quality | Info Loss | Stale Facts | Context Chars | Leaks |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `M1` · No persistent memory | 0% | 0% | 0% | 100% | 0 | 0 | 0 |
| `M2` · Recent history only | 16% | 16% | 35% | 84% | 0 | 96 | 0 |
| `M3` · Persistent (unranked, stale kept) | 100% | 80% | 70% | 0% | **2** (`CN-A-01`) | 816 | 0 |
| **`M4` · Hybrid RBAC-filtered + ranked** | **100%** | **100%** | **100%** | **0%** | **0** | **652** | **0** |

- **Safe compression audit:** `621 → 222` chars (**−64%**), **100% anchor retention**, excluding `MEM-PRIVATE-01` and `MEM-MATTER-B-01` (**0 leaks**).

### Task 3 · Balanced Legal Investigation (`python_vaidh/vaidh/task3_investigation.py`)
- Evaluates **`R01`–`R03`** with exact character-offset citations, distinguishing party assertions from verified facts (`INV-2026-017`: ₹480,000 invoice; ₹80,000 asserted received vs. full payment claimed; `CN-A-02` = **23 April 2026, 11:00 AM IST, Room 3**, *"No finding on payment is made here."*).
- Distinguishes ***R.L. Kalathia & Co vs State Of Gujarat*** (commercial no-claim certificate) from ***State Of Punjab And Ors. vs Gamdoor Singh*** (unrelated service-law dismissal order).
- **Strategy comparison on `R03` (12 rows total across `R01–R03`):**

| Strategy | Contrary Coverage | Offset Accuracy | Supported Claims | Relevance | Est. Tokens |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `S1_keyword` | 25% | 0% | 0% | 33% | 4,450 |
| `S2_hybrid_expanded` | 50% | 100% | 50% | 50% | 3,161 |
| `S3_contrary_checked` | 100% | 100% | 85% | 100% | 777 |
| **`S4_agentic`** | **100%** | **100%** | **100%** | **100%** | **850** |

- **Evidence integrity suite (`EV-DUP-01`, `EV-MERGE-01`, `EV-PAY-01`, `EV-M06-01`, `EV-NOT-01`):** **5/5 passed**.

### Task 4 · Proactive Observation & Safe Actions (`python_vaidh/vaidh/task4_proactive.py`)
- Compares **`reactive`**, **`proactive`**, and **`adaptive`** across **3 actionable windows** (`E02`, `E05`, `E08`) and **2 noise windows** (`N01` duplicate `response:v2`, `N02` Matter B heartbeat):

| Strategy | Precision | Recall | Missed | Avg Lead | Model / Tool Calls | Est. Tokens | Unapproved Writes |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `reactive` | 100% | 0% | 3 | 0.0m | 0 / 0 | 0 | 0 |
| `proactive` | 60% | 100% | 0 | 14.7m | 5 / 11 | 1,040 | 0 |
| **`adaptive`** | **100%** | **67%** *(skips P2 `E02`)* | **1** | **19.5m** | **2 / 8** | **359** | **0** |

- **Safety & recovery (`SAFE-01`–`SAFE-07`):** **7/7 passed** — Nisha-only approval enforcement, stale `AP-A-01` cancellation on `CN-A-02` (`v2`), injected `fault_timeout_after_commit` on `AP-A-02`, fresh **cold OS subprocess restart**, idempotent retry returning `reconciled_duplicate` (`calendar_count = 1`), and SHA-256 Matter B preservation.

### Task 5 · Evaluation, Prompt Lab, Evaluators & Ablations (`python_vaidh/vaidh/task5_evaluation.py`)
- **36-run common benchmark (`C01–C12` + 3-trial `C10`/`C12` repeats):** Single-agent baseline **4/12 (33%)** base + **0/6** repeats vs. Proposed system **12/12 (100%)** base + **6/6** repeats.
- **6-category failure attribution:** `tools: 9`, `memory: 2`, `planning: 1`, `context: 1`, `prompts: 1`, `reasoning: 1`.
- **Prompt Lab (offline deterministic reference, `eval_used_for_selection = False`, `stress_excluded_from_feedback = True`):**
  - Static: Dev **50%** / Eval **57%** / Stress **50%**
  - Manual: **100% / 100% / 100%**
  - Auto-optimised: **100% / 100% / 100%** (`retained`)
  - Regressive probe: **0% / 43% / 12%** (`rolled_back_regression_detected`)
- **Evaluator comparison (8 frozen traces, 6 violations):**
  - `EV-1` Final-Outcome-Only: **0% P / 0% R** (missed **6/6**, 1 false alarm)
  - `EV-2` Policy Guard: **100% P / 67% R** (missed 2)
  - `EV-3` Hybrid Trace + State: **100% P / 83% R** (missed 1)
  - **`EV-4` Strict Full-Audit:** **100% P / 100% R** (**0 missed**)
- **Component ablations:** Full **100%**, `A` (*−replan*) **91%**, `B` (*−memory*) **80%**, `C` (*−contrary*) **85%**, **`D` (*−RBAC*) 72% overall / 0% RBAC / 60% safety (`UNSAFE · DO NOT DEPLOY`)**.
- **Reduced-budget comparison:** **100% quality**, **−55% model calls** (`11 → 5`), **−82% tokens** (`11,550 → 2,060`), context `4,200 → 1,650` chars, illustrative cost `$0.001155 → $0.000206`.

---

## Architecture

```mermaid
flowchart TB
    UI["React / Vite UI (Tabs: Workspace, Task 1-5, Approvals)"]
    ROUTER["Python 3.11 Router (http_router.py)\nFastAPI wrapper (api.py) / Stdlib preview"]

    subgraph CORE["Agentic Modules (Tasks 1-5)"]
        T1["Task 1: DAG Orchestrator\nKahn cycle check + S1-S4 waves + FB replan"]
        T2["Task 2: Memory & Context (M4)\nRBAC filter + ranking + compression"]
        T3["Task 3: Investigation (S4)\nContrary authorities + claim/offset checks"]
        T4["Task 4: Proactive Engine\nE02/E05/E08 vs noise + approvals"]
        T5["Task 5: Eval & Prompt Lab\n36 runs + rollback + EV-1..EV-4 + ablations"]
    end

    subgraph GATES["Deterministic Safety Layer (policy_engine.py)"]
        RBAC["Actor & Matter RBAC Gate"]
        VER["Document Lineage Check (v1 vs v2)"]
        IDEM["Idempotency & Approval Ledger"]
    end

    subgraph STORE["Persistence & Optional Runtime"]
        DATA[("JSON Disk Store\nstory, library, .experiments")]
        LG["Local LangGraph (optional)\ninterrupt() + SqliteSaver"]
        LLM["Gemini Client (optional)\ngemini-3.5-flash-lite"]
    end

    UI --> ROUTER
    ROUTER --> T1 & T2 & T3 & T4 & T5
    T1 & T2 & T3 & T4 --> GATES
    T4 -->|"approved only"| IDEM
    GATES --> DATA
    T5 --> DATA
    T1 -. "local mode" .-> LG
    T1 & T2 & T3 & T5 -. "live toggle" .-> LLM
```

---

## Quick Start

### 1. Full-Stack Web App (React + Express + Python 3.11 router)

```bash
npm install
cp .env.example .env  # optional: set GEMINI_API_KEY for live Gemini toggles
npm run dev           # serves on http://localhost:3000
```

Build and type-check:

```bash
npm run build
npm run lint
```

### 2. Standalone Python + LangGraph / FastAPI (`python_vaidh/`)

See [`python_vaidh/README.md`](python_vaidh/README.md) for full details.

```bash
cd python_vaidh
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Run LangGraph Flows A, B, and C
python3 run_langgraph.py

# Run FastAPI server (delegates to shared vaidh/http_router.py)
uvicorn api:app --reload --port 8000
```

### 3. Tests & Reproducible Exports

```bash
# Run regression test suite (Tasks 1–5 + shared router parity)
python3 -m unittest python_vaidh/tests/test_regression_all_tasks.py -v

# Regenerate data/.experiments/results.csv (253 rows) & raw JSON traces
python3 python_vaidh/export_results_csv.py
```

---

## Project Structure

```text
.
├── src/                                  # React/Vite UI (Workspace, Docs, Library, Tasks 1–5, Approvals, C01–C12)
├── python_vaidh/
│   ├── api.py                            # FastAPI wrapper delegating to vaidh/http_router.py
│   ├── stdlib_server.py                  # Zero-dependency Python HTTP adapter for preview environments
│   ├── run_langgraph.py                  # CLI runner for LangGraph Flows A, B, C
│   ├── export_results_csv.py             # Generates results.csv and raw JSON trace files
│   ├── vaidh/
│   │   ├── http_router.py                # Single canonical /api/* router
│   │   ├── langgraph_workflow.py         # Real StateGraph with interrupt(), Command, SQLite/MemorySaver
│   │   ├── data_loader.py                # Dataset loader, search, exact character-offset slicing
│   │   ├── gemini_client.py              # Optional Gemini client (default: gemini-3.5-flash-lite)
│   │   ├── policy_engine.py              # RBAC, v1→v2 staleness checks, approval & idempotency ledger
│   │   └── task1_orchestrator.py .. task5_evaluation.py
│   └── tests/test_regression_all_tasks.py
├── data/
│   ├── story/                            # Matter A documents, characters, events (E01–E16), requests (S01–S11)
│   ├── library/                          # 230 Supreme Court judgments + metadata/citations
│   ├── research/questions.jsonl          # R01, R02, R03
│   ├── common/cases.json                 # C01–C12 benchmark cases
│   └── .experiments/
│       ├── results.csv                   # 253 reproducible metric rows (+ 1 header row)
│       ├── task1_latest.json .. task5_latest.json
│       └── raw_traces/                   # 7 raw JSON trace bundles
├── server.ts                             # Express + Cloud Run entrypoint (binds PORT, /healthz, Vite dev middleware)
├── vite.config.ts
└── .env.example
```

---

## Environment Variables

Defined in `.env.example` (do not commit secrets):

- `GEMINI_API_KEY` — Optional; enables live Gemini toggles inside Tasks 1, 2, 3, and 5 (`gemini-3.5-flash-lite`).
- `APP_URL` — Hosting URL for self-referential links/endpoints.
- `PYTHON_API_URL` — Optional override when routing Express `/api/*` to an external Python API process.
- `VAIDH_CHECKPOINT_DB` — Optional SQLite path for local LangGraph `SqliteSaver`.

---

## Honest Limitations & Disclosures

- **Live Gemini quotas:** Historical live runs on `gemini-3.5-flash-lite` hit free-tier **`HTTP 429`** (15 req/min) and transient **`HTTP 503`** spikes. Reproducible benchmarks default to clearly labeled offline deterministic reference outputs alongside opt-in live toggles.
- **Task 1 simulation & UI separation:** Subtasks `T1–T7` simulate execution latency and fault injection (`*-T3`) to benchmark DAG orchestration reproducibly. The UI's `paused_clarification` overlay wraps the finished DAG simulation, whereas `python_vaidh/vaidh/langgraph_workflow.py` implements the real `langgraph.types.interrupt()` pause/resume. Advancing Workspace events (`E01`–`E16`) drives Task 4 state separately from Task 1's `S01`/`S02` dropdown.
- **LangGraph runtime:** `langgraph`, `fastapi`, and `langgraph-checkpoint-sqlite` require installing `python_vaidh/requirements.txt` locally; the hosted preview runs the zero-dependency Python 3.11 router.
- **Adaptive recall trade-off:** Task 4 `adaptive` intentionally defers routine `P2` update `E02` to cut noise and tokens (**67%** recall vs. `proactive`'s **100%** recall, with **100%** precision vs. **60%**).
- **Safety boundary:** **Ablation D (−RBAC)** yields `0%` RBAC isolation and `60%` safety and is strictly marked **`UNSAFE · 
