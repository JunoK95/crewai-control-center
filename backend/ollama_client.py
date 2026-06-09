"""Thin async client for the local Ollama server."""
from __future__ import annotations

from typing import Any

import httpx

from config import settings


async def list_models() -> list[dict[str, Any]]:
    """Return models from Ollama /api/tags, normalised for the UI.

    Returns an empty list if Ollama is unreachable (caller decides how to show it).
    """
    url = f"{settings.ollama_base_url.rstrip('/')}/api/tags"
    async with httpx.AsyncClient(timeout=5.0) as client:
        resp = await client.get(url)
        resp.raise_for_status()
        data = resp.json()

    models: list[dict[str, Any]] = []
    for m in data.get("models", []):
        details = m.get("details", {}) or {}
        models.append(
            {
                "name": m.get("name", ""),
                "size": m.get("size", 0),
                "quantization": details.get("quantization_level", ""),
                "parameter_size": details.get("parameter_size", ""),
                "family": details.get("family", ""),
                "modified_at": m.get("modified_at", ""),
            }
        )
    return models


async def ping() -> bool:
    """True if the Ollama server answers."""
    url = f"{settings.ollama_base_url.rstrip('/')}/api/tags"
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            resp = await client.get(url)
            return resp.status_code == 200
    except Exception:
        return False
