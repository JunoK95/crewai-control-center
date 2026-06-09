"""Self-contained agent tools.

The web search tool works with no API key (DuckDuckGo via the ``ddgs`` package)
and transparently upgrades to Serper if ``SERPER_API_KEY`` is set. This lets the
verification/auditor agent do an independent live web search out of the box.
"""
from __future__ import annotations

import os

from crewai.tools import tool


@tool("web_search")
def web_search(query: str) -> str:
    """Search the web for current information such as prices, sales figures, or
    news. Input is a plain search query string. Returns the top results with
    titles, snippets, and URLs. Use it to independently verify facts and numbers
    against live sources."""
    return run_search(query)


def run_search(query: str, max_results: int = 6) -> str:
    # Prefer Serper (higher quality) when a key is configured; otherwise fall
    # back to key-free DuckDuckGo.
    key = os.environ.get("SERPER_API_KEY")
    if key:
        try:
            return _serper(query, key, max_results)
        except Exception:  # noqa: BLE001 — fall through to the keyless path
            pass

    try:
        from ddgs import DDGS
    except Exception:  # noqa: BLE001 — optional dependency
        return (
            "[web_search unavailable: install the 'ddgs' package "
            "(pip install ddgs) or set SERPER_API_KEY]"
        )

    try:
        results = DDGS().text(query, max_results=max_results) or []
    except Exception as e:  # noqa: BLE001 — network/rate-limit issues
        return f"[web_search failed: {e}]"

    if not results:
        return f"No web results found for: {query}"
    return _format(query, [
        (r.get("title", ""), r.get("body", "") or "", r.get("href", "")) for r in results
    ])


def _serper(query: str, key: str, max_results: int) -> str:
    import httpx

    resp = httpx.post(
        "https://google.serper.dev/search",
        headers={"X-API-KEY": key, "Content-Type": "application/json"},
        json={"q": query, "num": max_results},
        timeout=12,
    )
    resp.raise_for_status()
    data = resp.json()
    rows = [
        (it.get("title", ""), it.get("snippet", ""), it.get("link", ""))
        for it in (data.get("organic") or [])[:max_results]
    ]
    return _format(query, rows)


def _format(query: str, rows: list[tuple[str, str, str]]) -> str:
    lines = [f"Web search results for '{query}':"]
    for title, snippet, url in rows:
        lines.append(f"- {title}\n  {snippet[:240]}\n  {url}")
    return "\n".join(lines)
