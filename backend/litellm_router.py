"""Maps the platform's model strings + provider keys onto LiteLLM, and runs
lightweight provider connectivity tests.

CrewAI uses LiteLLM under the hood, so "routing" here mostly means: ensure the
right API key env vars are exported, and normalise Ollama model strings into the
``ollama/<model>`` form LiteLLM expects.
"""
from __future__ import annotations

import os

import httpx

from config import settings

# Which provider a bare model string implies, by prefix.
_PROVIDER_PREFIXES = {
    "gpt-": "openai",
    "o1": "openai",
    "o3": "openai",
    "claude": "anthropic",
    "groq/": "groq",
    "openrouter/": "openrouter",
    "ollama/": "ollama",
}

_KEY_ENV = {
    "openai": "OPENAI_API_KEY",
    "anthropic": "ANTHROPIC_API_KEY",
    "groq": "GROQ_API_KEY",
    "openrouter": "OPENROUTER_API_KEY",
}


def export_provider_keys() -> None:
    """Push configured keys into os.environ so LiteLLM/CrewAI pick them up."""
    for provider, key in settings.provider_keys.items():
        if key:
            os.environ[_KEY_ENV[provider]] = key
    # Point LiteLLM's Ollama integration at the configured base URL.
    os.environ.setdefault("OLLAMA_API_BASE", settings.ollama_base_url)


def infer_provider(model: str) -> str:
    model = (model or "").strip()
    for prefix, provider in _PROVIDER_PREFIXES.items():
        if model.startswith(prefix):
            return provider
    # A plain ollama tag like "llama3" or "mistral:7b" — assume local.
    return "ollama"


def normalise_model(model: str) -> str:
    """Return a LiteLLM-compatible model string.

    Bare Ollama tags (``llama3``, ``mistral:7b``) get the ``ollama/`` prefix so
    LiteLLM routes them locally rather than guessing a remote provider.
    """
    model = (model or "").strip()
    if not model:
        return "ollama/llama3"
    provider = infer_provider(model)
    if provider == "ollama" and not model.startswith("ollama/"):
        return f"ollama/{model}"
    return model


async def test_provider(provider: str, model: str | None = None) -> tuple[bool, str]:
    """Best-effort reachability check for a provider. Returns (ok, detail)."""
    provider = provider.lower()

    if provider == "ollama":
        url = f"{settings.ollama_base_url.rstrip('/')}/api/tags"
        try:
            async with httpx.AsyncClient(timeout=4.0) as client:
                r = await client.get(url)
            return (r.status_code == 200, f"HTTP {r.status_code}")
        except Exception as e:  # noqa: BLE001
            return (False, str(e))

    key = settings.provider_keys.get(provider, "")
    if not key:
        return (False, "No API key configured")

    endpoints = {
        "openai": ("https://api.openai.com/v1/models", {"Authorization": f"Bearer {key}"}),
        "anthropic": (
            "https://api.anthropic.com/v1/models",
            {"x-api-key": key, "anthropic-version": "2023-06-01"},
        ),
        "groq": ("https://api.groq.com/openai/v1/models", {"Authorization": f"Bearer {key}"}),
        "openrouter": (
            "https://openrouter.ai/api/v1/models",
            {"Authorization": f"Bearer {key}"},
        ),
    }
    if provider not in endpoints:
        return (False, f"Unknown provider '{provider}'")

    url, headers = endpoints[provider]
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            r = await client.get(url, headers=headers)
        if r.status_code in (200, 201):
            return (True, "Authenticated")
        return (False, f"HTTP {r.status_code}: {r.text[:120]}")
    except Exception as e:  # noqa: BLE001
        return (False, str(e))
