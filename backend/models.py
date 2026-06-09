"""SQLAlchemy ORM models: crews, agents (stored as JSON graph), and runs.

A crew config is intentionally stored as a single JSON blob (``graph``) so it
round-trips losslessly with the React Flow canvas and is trivially exportable
as a self-contained file. Run history is a normalised table for analytics.
"""
from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone

from sqlalchemy import Float, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from database import Base


def _uuid() -> str:
    return str(uuid.uuid4())


def _now() -> datetime:
    return datetime.now(timezone.utc)


class Crew(Base):
    __tablename__ = "crews"

    id: Mapped[str] = mapped_column(String, primary_key=True, default=_uuid)
    name: Mapped[str] = mapped_column(String, nullable=False, default="Untitled Crew")
    description: Mapped[str] = mapped_column(Text, default="")
    # Full React Flow graph: {"nodes": [...], "edges": [...]} serialised as JSON.
    graph: Mapped[str] = mapped_column(Text, default="{}")
    created_at: Mapped[datetime] = mapped_column(default=_now)
    updated_at: Mapped[datetime] = mapped_column(default=_now, onupdate=_now)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "description": self.description,
            "graph": json.loads(self.graph or "{}"),
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }


class Run(Base):
    __tablename__ = "runs"

    id: Mapped[str] = mapped_column(String, primary_key=True, default=_uuid)
    crew_id: Mapped[str | None] = mapped_column(String, nullable=True)
    crew_name: Mapped[str] = mapped_column(String, default="")
    status: Mapped[str] = mapped_column(String, default="running")  # running/complete/failed
    started_at: Mapped[datetime] = mapped_column(default=_now)
    finished_at: Mapped[datetime | None] = mapped_column(nullable=True)
    duration_seconds: Mapped[float] = mapped_column(Float, default=0.0)
    total_tokens: Mapped[int] = mapped_column(Integer, default=0)
    # Per-agent token usage: {"agent_id": {"role": str, "tokens": int}}
    token_usage: Mapped[str] = mapped_column(Text, default="{}")
    final_output: Mapped[str] = mapped_column(Text, default="")
    # Full ordered list of streamed events (WebSocket schema) as JSON.
    events: Mapped[str] = mapped_column(Text, default="[]")
    error: Mapped[str] = mapped_column(Text, default="")

    def to_dict(self, include_events: bool = True) -> dict:
        data = {
            "id": self.id,
            "crew_id": self.crew_id,
            "crew_name": self.crew_name,
            "status": self.status,
            "started_at": self.started_at.isoformat() if self.started_at else None,
            "finished_at": self.finished_at.isoformat() if self.finished_at else None,
            "duration_seconds": self.duration_seconds,
            "total_tokens": self.total_tokens,
            "token_usage": json.loads(self.token_usage or "{}"),
            "final_output": self.final_output,
            "error": self.error,
        }
        if include_events:
            data["events"] = json.loads(self.events or "[]")
        return data
