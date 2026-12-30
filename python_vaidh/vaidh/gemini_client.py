"""Minimal Gemini text helper: prefers google-genai SDK, falls back to stdlib REST."""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request

try:
    from google import genai
except ImportError:
    genai = None

DEFAULT_MODEL = "gemini-3.5-flash-lite"


def generate_text(
    prompt: str,
    *,
    system_instruction: str | None = None,
    model: str | None = None,
    timeout: int = 45,
) -> tuple[str, str]:
    """Return (text, backend_used). Raises RuntimeError if key missing or API fails."""
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is not set.")
    chosen_model = model or os.environ.get("GEMINI_MODEL") or DEFAULT_MODEL

    if genai is not None:
        client = genai.Client(api_key=api_key)
        kwargs: dict[str, object] = {"model": chosen_model, "contents": prompt}
        if system_instruction:
            kwargs["config"] = {"system_instruction": system_instruction}
        resp = client.models.generate_content(**kwargs)
        text = (getattr(resp, "text", None) or "").strip()
        return text, f"google-genai:{chosen_model}"

    url = f"https://generativelanguage.googleapis.com/v1beta/models/{chosen_model}:generateContent"
    payload: dict[str, object] = {
        "contents": [{"parts": [{"text": prompt}]}],
    }
    if system_instruction:
        payload["systemInstruction"] = {"parts": [{"text": system_instruction}]}

    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "x-goog-api-key": api_key,
            "User-Agent": "vaidh-python-port",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as err:
        detail = err.read().decode("utf-8", "ignore")
        try:
            detail = json.loads(detail).get("error", {}).get("message", detail)
        except Exception:
            pass
        raise RuntimeError(f"Gemini HTTP {err.code}: {detail}") from err

    candidates = data.get("candidates") or []
    parts = (candidates[0].get("content") or {}).get("parts") or [] if candidates else []
    text = "".join(p.get("text", "") for p in parts).strip()
    return text, f"stdlib-rest:{chosen_model}"
