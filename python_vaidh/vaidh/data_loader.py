from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

# Default data directory sits one level above python_vaidh/
DATA_ROOT = Path(__file__).resolve().parents[2] / "data"


def _read_json(rel_path: str) -> Any:
    return json.loads((DATA_ROOT / rel_path).read_text(encoding="utf-8"))


def _read_jsonl(rel_path: str) -> list[dict[str, Any]]:
    raw = (DATA_ROOT / rel_path).read_text(encoding="utf-8")
    return [json.loads(line) for line in raw.splitlines() if line.strip()]


def _safe_json(raw: Any, fallback: Any) -> Any:
    if raw is None:
        return fallback
    if not isinstance(raw, str):
        return raw
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return fallback


@dataclass
class Dataset:
    actors: list[dict[str, Any]]
    actors_by_id: dict[str, dict[str, Any]]
    story_documents: list[dict[str, Any]]
    story_docs_by_key: dict[str, dict[str, Any]]
    story_events: list[dict[str, Any]]
    story_requests: list[dict[str, Any]]
    research_questions: list[dict[str, Any]]
    benchmark_cases: list[dict[str, Any]]
    judgments: list[dict[str, Any]]
    judgments_by_id: dict[str, dict[str, Any]]
    library_stats: dict[str, int] = field(default_factory=dict)


_CACHED_DATASET: Dataset | None = None


def get_dataset() -> Dataset:
    global _CACHED_DATASET
    if _CACHED_DATASET is not None:
        return _CACHED_DATASET

    actors = _read_json("story/characters.json")["characters"]
    actors_by_id = {a["actor_id"]: a for a in actors}

    story_documents = _read_jsonl("story/documents.jsonl")
    story_docs_by_key = {f"{d['document_id']}:{d['version']}": d for d in story_documents}

    story_events = sorted(_read_jsonl("story/events.jsonl"), key=lambda e: e.get("sequence", 0))
    story_requests = _read_jsonl("story/requests.jsonl")
    research_questions = _read_jsonl("research/questions.jsonl")
    benchmark_cases = _read_json("common/cases.json")

    summaries = {
        row["document_id"]: _safe_json(row.get("data"), {}).get("text")
        for row in _read_jsonl("library/summaries.jsonl")
    }
    conclusions = {
        row["document_id"]: _safe_json(row.get("data"), {}).get("text")
        for row in _read_jsonl("library/conclusions.jsonl")
    }
    citations = {
        row["document_id"]: _safe_json(row.get("data"), [])
        for row in _read_jsonl("library/citations.jsonl")
    }
    metadata = {
        row["document_id"]: _safe_json(row.get("data"), {})
        for row in _read_jsonl("library/metadata.jsonl")
    }

    judgments: list[dict[str, Any]] = []
    for row in _read_jsonl("library/judgments.jsonl"):
        doc_id = row["document_id"]
        summary = summaries.get(doc_id)
        conclusion = conclusions.get(doc_id)
        judgments.append(
            {
                "document_id": doc_id,
                "title": row.get("title") or "Untitled Judgment",
                "court": row.get("court") or "Supreme Court of India",
                "decision_date": row.get("decision_date") or "Undated",
                "citations": row.get("citations") or "",
                "bench": row.get("bench") or "",
                "word_count": int(row.get("word_count") or 0),
                "source_version": row.get("source_version") or "clean_v1",
                "text_sha256": row.get("text_sha256") or "",
                "text": row.get("text") or "",
                "abstractive_summary": summary,
                "conclusion": conclusion,
                "extracted_citations": citations.get(doc_id) or [],
                "metadata_annotation": metadata.get(doc_id) or None,
            }
        )

    _CACHED_DATASET = Dataset(
        actors=actors,
        actors_by_id=actors_by_id,
        story_documents=story_documents,
        story_docs_by_key=story_docs_by_key,
        story_events=story_events,
        story_requests=story_requests,
        research_questions=research_questions,
        benchmark_cases=benchmark_cases,
        judgments=judgments,
        judgments_by_id={j["document_id"]: j for j in judgments},
        library_stats={
            "total_judgments": len(judgments),
            "with_summaries": sum(1 for j in judgments if j["abstractive_summary"]),
            "with_conclusions": sum(1 for j in judgments if j["conclusion"]),
        },
    )
    return _CACHED_DATASET


def slice_passage(document_id: str, start: int, end: int) -> str:
    j = get_dataset().judgments_by_id.get(document_id)
    if not j:
        return ""
    text = j["text"]
    s = max(0, min(start, len(text)))
    e = max(s, min(end, len(text)))
    return text[s:e]


def slice_passage_with_context(document_id: str, start: int, end: int, pad: int = 350) -> dict[str, Any] | None:
    j = get_dataset().judgments_by_id.get(document_id)
    if not j:
        return None
    text = j["text"]
    s = max(0, min(int(start), len(text)))
    e = max(s, min(int(end), len(text)))
    return {
        "document_id": document_id,
        "title": j["title"],
        "start": s,
        "end": e,
        "passage": text[s:e],
        "context_before": text[max(0, s - pad) : s],
        "context_after": text[e : min(len(text), e + pad)],
    }


def search_judgments_rich(
    query: str = "",
    limit: int = 40,
    sort_by: str = "relevance",
    only_with_conclusion: bool = False,
) -> list[dict[str, Any]]:
    ds = get_dataset()
    terms = [t for t in re.split(r"[^a-z0-9]+", (query or "").lower()) if len(t) >= 2]
    results: list[dict[str, Any]] = []
    for j in ds.judgments:
        if only_with_conclusion and not j["conclusion"]:
            continue
        if terms:
            hay = " ".join(
                [
                    j["title"],
                    j["citations"],
                    j["abstractive_summary"] or "",
                    j["conclusion"] or "",
                    j["text"][:5000],
                ]
            ).lower()
            score = sum(hay.count(t) for t in terms)
            if score == 0:
                continue
        else:
            score = 1
        results.append(
            {
                "document_id": j["document_id"],
                "title": j["title"],
                "court": j["court"],
                "decision_date": j["decision_date"],
                "citations": j["citations"],
                "bench": j["bench"],
                "word_count": j["word_count"],
                "source_version": j["source_version"],
                "has_summary": bool(j["abstractive_summary"]),
                "has_conclusion": bool(j["conclusion"]),
                "abstractive_summary": j["abstractive_summary"],
                "conclusion": j["conclusion"],
                "excerpt": (j["text"][:260]).replace("\n", " "),
                "score": score,
            }
        )
    if sort_by == "date_desc":
        results.sort(key=lambda x: x["decision_date"], reverse=True)
    elif sort_by == "date_asc":
        results.sort(key=lambda x: x["decision_date"])
    else:
        results.sort(key=lambda x: x["score"], reverse=True)
    return results[: max(1, min(int(limit or 40), 230))]


def search_judgments(query: str, limit: int = 6) -> list[dict[str, Any]]:
    return search_judgments_rich(query, limit=limit)
