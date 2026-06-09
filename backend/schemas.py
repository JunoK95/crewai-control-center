"""Pydantic request/response schemas for the REST API."""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class CrewIn(BaseModel):
    name: str = "Untitled Crew"
    description: str = ""
    graph: dict[str, Any] = Field(default_factory=dict)


class CrewOut(BaseModel):
    id: str
    name: str
    description: str
    graph: dict[str, Any]
    created_at: str | None = None
    updated_at: str | None = None


class RunIn(BaseModel):
    """Start a run. Either reference a saved crew by id, or pass an inline graph
    (so unsaved canvases can still be executed)."""

    crew_id: str | None = None
    graph: dict[str, Any] | None = None
    inputs: dict[str, Any] = Field(default_factory=dict)


class RunOut(BaseModel):
    id: str
    crew_id: str | None = None
    crew_name: str = ""
    status: str
    started_at: str | None = None
    finished_at: str | None = None
    duration_seconds: float = 0.0
    total_tokens: int = 0
    token_usage: dict[str, Any] = Field(default_factory=dict)
    final_output: str = ""
    error: str = ""
    events: list[dict[str, Any]] | None = None


class ProviderTestIn(BaseModel):
    provider: Literal["openai", "anthropic", "groq", "openrouter", "ollama"]
    model: str | None = None


class ProviderTestOut(BaseModel):
    provider: str
    reachable: bool
    detail: str = ""


class WSEvent(BaseModel):
    """Canonical real-time event schema streamed over the WebSocket."""

    type: Literal[
        "thought",
        "tool_call",
        "tool_result",
        "delegation",
        "task_start",
        "task_complete",
        "run_complete",
        "error",
    ]
    agent_id: str = ""
    content: str = ""
    timestamp: str = ""
    metadata: dict[str, Any] = Field(default_factory=dict)
