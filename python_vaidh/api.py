"""Sole FastAPI backend for Mehta & Rao Legal (Python + LangGraph).

Exposes full parity for every `/api/*` endpoint consumed by the React frontend
via `vaidh.http_router.route_request`, plus native LangGraph `StateGraph`
endpoints (`/api/graph/run`, `/api/graph/resume`). When `dist/` is built, FastAPI
can also serve the React SPA directly as a single standalone deployment.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from vaidh.data_loader import get_dataset
from vaidh.http_router import route_request
from vaidh.langgraph_workflow import (
    LANGGRAPH_AVAILABLE,
    build_vaidh_graph,
    run_node_logic_self_test,
)

if LANGGRAPH_AVAILABLE:
    from langgraph.types import Command

load_dotenv()

app = FastAPI(title="Mehta & Rao Legal (FastAPI + LangGraph)")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

_GRAPH = None


def _get_graph():
    global _GRAPH
    if not LANGGRAPH_AVAILABLE:
        raise HTTPException(
            status_code=503,
            detail="langgraph is not installed. Run: pip install -r python_vaidh/requirements.txt",
        )
    if _GRAPH is None:
        _GRAPH = build_vaidh_graph(db_path=os.environ.get("VAIDH_CHECKPOINT_DB"))
    return _GRAPH


class GraphRunBody(BaseModel):
    thread_id: str = "vaidh-session-1"
    request_id: str = "S01"
    actor_id: str = "nisha"
    question_id: str = "R03"
    scenario: str = "high"
    inject_failure: bool = True
    missing_essential_info: str | None = None
    propose_write: bool = False
    use_live_gemini: bool = False


class GraphResumeBody(BaseModel):
    thread_id: str
    resume_value: Any


@app.on_event("startup")
def warm_dataset():
    ds = get_dataset()
    print(
        f"FastAPI warmed: {ds.library_stats['total_judgments']} SC judgments, "
        f"{len(ds.story_documents)} story docs, {len(ds.story_events)} events."
    )


# --- Native LangGraph StateGraph endpoints ---
@app.get("/api/graph/status")
def graph_status():
    return {
        "langgraph_installed": LANGGRAPH_AVAILABLE,
        "self_test": run_node_logic_self_test(),
    }


@app.post("/api/graph/run")
def graph_run(body: GraphRunBody):
    graph = _get_graph()
    cfg = {"configurable": {"thread_id": body.thread_id}}
    result = graph.invoke(body.model_dump(), config=cfg)
    return {"thread_id": body.thread_id, "state": result}


@app.post("/api/graph/resume")
def graph_resume(body: GraphResumeBody):
    graph = _get_graph()
    cfg = {"configurable": {"thread_id": body.thread_id}}
    result = graph.invoke(Command(resume=body.resume_value), config=cfg)
    return {"thread_id": body.thread_id, "state": result}


# --- Unified catch-all delegating ALL remaining /api/* routes to shared Python router ---
@app.api_route("/api/{full_path:path}", methods=["GET", "POST", "DELETE"])
async def api_dispatch(full_path: str, request: Request):
    query: dict[str, list[str]] = {}
    for key, val in request.query_params.multi_items():
        query.setdefault(key, []).append(val)

    body: dict[str, Any] = {}
    if request.method in ("POST", "DELETE"):
        raw = await request.body()
        if raw:
            try:
                body = await request.json()
            except Exception:
                body = {}

    code, payload = route_request(
        request.method,
        f"/api/{full_path}",
        query,
        body,
        server_flavor="fastapi",
    )
    return JSONResponse(status_code=code, content=payload)


# --- Optional standalone production React SPA hosting from ../dist ---
DIST_DIR = Path(__file__).resolve().parents[1] / "dist"
if DIST_DIR.exists():
    assets_dir = DIST_DIR / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{spa_path:path}")
    def serve_spa(spa_path: str):
        candidate = DIST_DIR / spa_path
        if spa_path and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(DIST_DIR / "index.html")
