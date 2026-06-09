"""FastAPI entry point: REST API + WebSocket streaming for the CrewAI platform."""
from __future__ import annotations

import asyncio
import json
import logging
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import desc
from sqlalchemy.orm import Session

import crew_runner
import ollama_client
from config import settings
from crew_runner import manager
from database import get_db, init_db
from litellm_router import test_provider
from models import Crew, Run
from schemas import (
    CrewIn,
    CrewOut,
    ProviderTestIn,
    ProviderTestOut,
    RunIn,
    RunOut,
)

logging.basicConfig(level=getattr(logging, settings.log_level.upper(), logging.INFO))
logger = logging.getLogger("crewai-platform")

@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    logger.info("Database initialised at %s", settings.database_url)
    yield


app = FastAPI(title="CrewAI Orchestration Platform", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# --------------------------------------------------------------------------- #
# Health
# --------------------------------------------------------------------------- #


@app.get("/health")
async def health(db: Session = Depends(get_db)) -> dict:
    db_ok = "ok"
    try:
        db.execute(__import__("sqlalchemy").text("SELECT 1"))
    except Exception as e:  # noqa: BLE001
        db_ok = f"error: {e}"
    ollama_ok = "reachable" if await ollama_client.ping() else "unreachable"
    status = "ok" if db_ok == "ok" else "degraded"
    return {"status": status, "db": db_ok, "ollama": ollama_ok}


# --------------------------------------------------------------------------- #
# Crews
# --------------------------------------------------------------------------- #


@app.post("/api/crews", response_model=CrewOut)
def create_or_update_crew(payload: CrewIn, db: Session = Depends(get_db)) -> dict:
    graph = dict(payload.graph) if isinstance(payload.graph, dict) else {}
    crew_id = graph.get("id")
    crew = db.get(Crew, crew_id) if crew_id else None
    if crew is None:
        crew = Crew()
        db.add(crew)
        db.flush()  # assign the generated id before embedding it in the graph
    # Embed the crew id in the stored graph so re-saving updates in place
    # (and the exported JSON round-trips its identity).
    graph["id"] = crew.id
    crew.name = payload.name
    crew.description = payload.description
    crew.graph = json.dumps(graph)
    db.commit()
    db.refresh(crew)
    return crew.to_dict()


@app.get("/api/crews", response_model=list[CrewOut])
def list_crews(db: Session = Depends(get_db)) -> list[dict]:
    crews = db.query(Crew).order_by(desc(Crew.updated_at)).all()
    return [c.to_dict() for c in crews]


@app.get("/api/crews/{crew_id}", response_model=CrewOut)
def get_crew(crew_id: str, db: Session = Depends(get_db)) -> dict:
    crew = db.get(Crew, crew_id)
    if crew is None:
        raise HTTPException(404, "Crew not found")
    return crew.to_dict()


@app.delete("/api/crews/{crew_id}")
def delete_crew(crew_id: str, db: Session = Depends(get_db)) -> dict:
    crew = db.get(Crew, crew_id)
    if crew is None:
        raise HTTPException(404, "Crew not found")
    db.delete(crew)
    db.commit()
    return {"deleted": crew_id}


# --------------------------------------------------------------------------- #
# Runs
# --------------------------------------------------------------------------- #


@app.post("/api/runs", response_model=RunOut)
async def start_run(payload: RunIn, db: Session = Depends(get_db)) -> dict:
    graph = payload.graph
    crew_name = "Inline Crew"
    crew_id = payload.crew_id
    if graph is None and crew_id:
        crew = db.get(Crew, crew_id)
        if crew is None:
            raise HTTPException(404, "Crew not found")
        graph = json.loads(crew.graph or "{}")
        crew_name = crew.name
    if not graph:
        raise HTTPException(400, "Provide either crew_id or an inline graph")

    run = Run(crew_id=crew_id, crew_name=crew_name, status="running")
    db.add(run)
    db.commit()
    db.refresh(run)

    # Kick off the run in the background; events stream over the WebSocket.
    asyncio.create_task(crew_runner.execute_run(run.id, graph, payload.inputs))
    return run.to_dict(include_events=False)


@app.get("/api/runs", response_model=list[RunOut])
def list_runs(db: Session = Depends(get_db)) -> list[dict]:
    runs = db.query(Run).order_by(desc(Run.started_at)).limit(200).all()
    return [r.to_dict(include_events=False) for r in runs]


@app.get("/api/runs/{run_id}", response_model=RunOut)
def get_run(run_id: str, db: Session = Depends(get_db)) -> dict:
    run = db.get(Run, run_id)
    if run is None:
        raise HTTPException(404, "Run not found")
    return run.to_dict(include_events=True)


# --------------------------------------------------------------------------- #
# Models
# --------------------------------------------------------------------------- #


@app.get("/api/models/ollama")
async def get_ollama_models() -> dict:
    try:
        models = await ollama_client.list_models()
        return {"reachable": True, "models": models}
    except Exception as e:  # noqa: BLE001
        return {"reachable": False, "models": [], "detail": str(e)}


@app.post("/api/models/test", response_model=ProviderTestOut)
async def test_model_provider(payload: ProviderTestIn) -> dict:
    ok, detail = await test_provider(payload.provider, payload.model)
    return {"provider": payload.provider, "reachable": ok, "detail": detail}


# --------------------------------------------------------------------------- #
# WebSocket: live run event stream
# --------------------------------------------------------------------------- #


@app.websocket("/ws/runs/{run_id}")
async def ws_run(websocket: WebSocket, run_id: str) -> None:
    await websocket.accept()
    queue = manager.subscribe(run_id)
    try:
        while True:
            event = await queue.get()
            if event is None:  # stream finished sentinel
                await websocket.send_json({"type": "stream_end", "run_id": run_id})
                break
            await websocket.send_json(event)
    except WebSocketDisconnect:
        pass
    finally:
        manager.unsubscribe(run_id, queue)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=settings.backend_port, reload=True)
