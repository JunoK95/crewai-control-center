"""Core orchestration: translate a React Flow graph into a CrewAI crew, run it
in a worker thread, and stream agent events to any WebSocket subscribers.

Design notes
------------
* CrewAI is synchronous, so each run executes inside ``asyncio.to_thread``.
* Events are fanned out through an in-memory pub/sub (:class:`RunManager`):
  the WebSocket endpoint subscribes a queue, the runner publishes events from
  the worker thread via ``loop.call_soon_threadsafe``.
* If CrewAI / a model is unavailable, we still emit a structured ``error`` event
  and a terminal ``run_complete`` so the UI never hangs.
"""
from __future__ import annotations

import asyncio
import json
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Callable

from config import settings
from database import SessionLocal
from litellm_router import export_provider_keys, normalise_model
from models import Run

# --------------------------------------------------------------------------- #
# Pub/sub run manager
# --------------------------------------------------------------------------- #


class RunManager:
    """Tracks active runs and fans events out to WebSocket subscribers."""

    def __init__(self) -> None:
        self._subscribers: dict[str, list[asyncio.Queue]] = {}
        # Replay buffer so a WS client that connects slightly late still gets
        # every event from the start of the run.
        self._buffers: dict[str, list[dict[str, Any]]] = {}
        self._done: set[str] = set()
        self._sema = asyncio.Semaphore(settings.max_concurrent_runs)

    def subscribe(self, run_id: str) -> asyncio.Queue:
        q: asyncio.Queue = asyncio.Queue()
        self._subscribers.setdefault(run_id, []).append(q)
        # Replay anything already emitted.
        for ev in self._buffers.get(run_id, []):
            q.put_nowait(ev)
        if run_id in self._done:
            q.put_nowait(None)  # sentinel: stream finished
        return q

    def unsubscribe(self, run_id: str, q: asyncio.Queue) -> None:
        subs = self._subscribers.get(run_id)
        if subs and q in subs:
            subs.remove(q)

    def publish(self, run_id: str, event: dict[str, Any]) -> None:
        self._buffers.setdefault(run_id, []).append(event)
        for q in self._subscribers.get(run_id, []):
            q.put_nowait(event)

    def finish(self, run_id: str) -> None:
        self._done.add(run_id)
        for q in self._subscribers.get(run_id, []):
            q.put_nowait(None)

    def cleanup(self, run_id: str) -> None:
        self._subscribers.pop(run_id, None)
        self._buffers.pop(run_id, None)
        self._done.discard(run_id)

    @property
    def semaphore(self) -> asyncio.Semaphore:
        return self._sema


manager = RunManager()


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _event(
    type_: str, agent_id: str = "", content: str = "", **metadata: Any
) -> dict[str, Any]:
    return {
        "type": type_,
        "agent_id": agent_id,
        "content": content,
        "timestamp": _now_iso(),
        "metadata": metadata,
    }


# --------------------------------------------------------------------------- #
# Graph -> CrewAI translation
# --------------------------------------------------------------------------- #


def _parse_graph(
    graph: dict[str, Any],
) -> tuple[list[dict], list[dict], list[dict], list[dict]]:
    """Split a React Flow graph into agent, task, and data nodes plus edges."""
    nodes = graph.get("nodes", []) or []
    edges = graph.get("edges", []) or []

    def kind(n: dict) -> str:
        return n.get("type") or n.get("data", {}).get("kind") or ""

    agents = [n for n in nodes if kind(n) == "agent"]
    tasks = [n for n in nodes if kind(n) == "task"]
    data = [n for n in nodes if kind(n) == "data"]
    return agents, tasks, data, edges


# Cap injected reference data so a huge file can't blow the model's context.
_MAX_DATA_CHARS = 12000


def _data_for_targets(data_nodes: list[dict], edges: list[dict]) -> dict[str, list[tuple[str, str]]]:
    """Map each node id connected to a data node -> list of (label, content).

    An edge between a data node and an agent/task (in either direction) means the
    data feeds that agent/task.
    """
    by_id = {n.get("id"): n for n in data_nodes}
    out: dict[str, list[tuple[str, str]]] = {}
    for e in edges:
        s, t = e.get("source"), e.get("target")
        for data_id, other in ((s, t), (t, s)):
            if data_id in by_id and other:
                d = by_id[data_id].get("data", {}) or {}
                content = (d.get("content") or "").strip()
                if not content:
                    continue
                if len(content) > _MAX_DATA_CHARS:
                    content = content[:_MAX_DATA_CHARS] + "\n…[truncated]"
                out.setdefault(other, []).append((d.get("label") or "Reference", content))
    return out


def _build_tools(names: list[str]) -> list[Any]:
    """Map tool-name strings to CrewAI tool instances via the optional
    ``crewai_tools`` package. Unknown names or a missing package yield no tools
    (the agent simply runs without them)."""
    names = [n.strip().lower() for n in (names or []) if n and n.strip()]
    if not names:
        return []
    try:
        import crewai_tools as ct
    except Exception:  # noqa: BLE001 — optional dependency
        return []

    registry = {
        "web_search": getattr(ct, "SerperDevTool", None),
        "serper": getattr(ct, "SerperDevTool", None),
        "scrape": getattr(ct, "ScrapeWebsiteTool", None),
        "website": getattr(ct, "ScrapeWebsiteTool", None),
        "file_read": getattr(ct, "FileReadTool", None),
        "directory_read": getattr(ct, "DirectoryReadTool", None),
        "csv_search": getattr(ct, "CSVSearchTool", None),
    }
    tools: list[Any] = []
    for n in names:
        cls = registry.get(n)
        if cls is not None:
            try:
                tools.append(cls())
            except Exception:  # noqa: BLE001 — tool may need a key/config
                pass
    return tools


def _agent_data(node: dict) -> dict[str, Any]:
    d = node.get("data", {}) or {}
    return {
        "id": node.get("id", str(uuid.uuid4())),
        "role": d.get("role", "Agent"),
        "goal": d.get("goal", "Complete the assigned task."),
        "backstory": d.get("backstory", "An autonomous AI agent."),
        "model": normalise_model(d.get("model", "")),
        "tools": d.get("tools", []) or [],
        "allow_delegation": bool(d.get("allowDelegation", False)),
    }


# --------------------------------------------------------------------------- #
# Execution
# --------------------------------------------------------------------------- #


def _run_crew_sync(
    graph: dict[str, Any],
    inputs: dict[str, Any],
    emit: Callable[[dict[str, Any]], None],
) -> dict[str, Any]:
    """Build and execute the crew. Runs on a worker thread. Returns a result
    summary dict. ``emit`` is a thread-safe event publisher."""
    export_provider_keys()

    # Imported lazily so the API still boots if CrewAI has a heavy import cost
    # or an optional dependency is missing in some environments.
    from crewai import Agent, Crew, Process, Task

    agent_nodes, task_nodes, data_nodes, edges = _parse_graph(graph)
    if not agent_nodes:
        raise ValueError("Crew has no agent nodes — add at least one agent.")

    # Reference data attached to agents/tasks, keyed by the connected node id.
    data_by_target = _data_for_targets(data_nodes, edges)

    # Build CrewAI agents keyed by node id, with a per-step callback that maps
    # CrewAI's step output onto our event schema.
    agents: dict[str, Any] = {}
    token_usage: dict[str, dict[str, Any]] = {}

    def make_step_cb(agent_id: str, role: str):
        def _cb(step: Any) -> None:
            text = _stringify_step(step)
            etype, content = _classify_step(text)
            emit(_event(etype, agent_id=agent_id, content=content, role=role))

        return _cb

    meta: dict[str, dict[str, Any]] = {}
    for node in agent_nodes:
        a = _agent_data(node)
        meta[a["id"]] = a
        token_usage[a["id"]] = {"role": a["role"], "tokens": 0}
        tools = _build_tools(a["tools"])
        agents[a["id"]] = Agent(
            role=a["role"],
            goal=a["goal"],
            backstory=a["backstory"],
            llm=a["model"],
            allow_delegation=a["allow_delegation"],
            tools=tools,
            verbose=True,
            step_callback=make_step_cb(a["id"], a["role"]),
        )
        emit(
            _event(
                "delegation",
                agent_id=a["id"],
                content=f"{a['role']} · {a['model']}",
                model=a["model"],
                role=a["role"],
            )
        )

    # Build one task per participating agent, ordered by the agent->agent
    # dependency edges so upstream agents run first. Each downstream task's
    # `context` is wired to its upstream tasks, so e.g. the writer actually
    # waits for and consumes the researcher's output instead of finishing first.
    agent_ids = list(agents.keys())
    ordered_ids = _order_agents(agent_ids, edges)
    upstream = _direct_upstream(agent_ids, edges)

    # A task node attached to an agent supplies that agent's task spec; agents
    # with no attached task node fall back to their goal.
    task_data_by_agent: dict[str, dict[str, Any]] = {}
    task_node_by_agent: dict[str, str] = {}
    for tnode in task_nodes:
        aid = _task_agent_id(tnode["id"], edges, agents)
        if aid and aid not in task_data_by_agent:
            task_data_by_agent[aid] = tnode.get("data", {}) or {}
            task_node_by_agent[aid] = tnode["id"]

    tasks: list[Any] = []
    task_by_agent: dict[str, Any] = {}
    for aid in ordered_ids:
        a = meta[aid]
        td = task_data_by_agent.get(aid, {})
        description = td.get("description") or a["goal"]
        expected = td.get("expectedOutput") or "A thorough result fulfilling the agent's goal."

        # Inject reference data attached to this agent and/or its task node.
        refs = list(data_by_target.get(aid, []))
        refs += list(data_by_target.get(task_node_by_agent.get(aid, ""), []))
        if refs:
            block = "\n\n".join(f"### Reference: {label}\n{content}" for label, content in refs)
            description = (
                f"{description}\n\n"
                f"Use the following reference material to complete the task:\n\n{block}"
            )

        ctx = [task_by_agent[u] for u in upstream.get(aid, []) if u in task_by_agent]
        task_kwargs: dict[str, Any] = {
            "description": description,
            "expected_output": expected,
            "agent": agents[aid],
        }
        if ctx:
            task_kwargs["context"] = ctx
        t = Task(**task_kwargs)
        task_by_agent[aid] = t
        tasks.append((t, aid, td.get("label") or a["role"]))

    for _, agent_id, label in tasks:
        emit(
            _event(
                "task_start",
                agent_id=agent_id,
                content=label,
                task_node_id=task_node_by_agent.get(agent_id, ""),
            )
        )

    crew = Crew(
        agents=list(agents.values()),
        tasks=[t for t, _, _ in tasks],
        process=Process.sequential,
        verbose=True,
    )

    result = crew.kickoff(inputs=inputs or {})

    # Pull token usage from CrewAI's metrics if available.
    total_tokens = 0
    try:
        usage = getattr(crew, "usage_metrics", None)
        if usage is not None:
            total = getattr(usage, "total_tokens", None)
            if total is None and isinstance(usage, dict):
                total = usage.get("total_tokens", 0)
            total_tokens = int(total or 0)
    except Exception:  # noqa: BLE001
        total_tokens = 0

    # Distribute total tokens evenly across agents as a reasonable estimate
    # (CrewAI does not expose reliable per-agent token counts in all versions).
    if total_tokens and token_usage:
        per = total_tokens // len(token_usage)
        for v in token_usage.values():
            v["tokens"] = per

    for _, agent_id, label in tasks:
        emit(
            _event(
                "task_complete",
                agent_id=agent_id,
                content=label,
                task_node_id=task_node_by_agent.get(agent_id, ""),
            )
        )

    final = str(getattr(result, "raw", result))
    return {
        "final_output": final,
        "total_tokens": total_tokens,
        "token_usage": token_usage,
    }


def _task_agent_id(task_id: str, edges: list[dict], agents: dict[str, Any]) -> str:
    """Find the agent node connected to a task node."""
    for e in edges:
        src, tgt = e.get("source"), e.get("target")
        if tgt == task_id and src in agents:
            return src
        if src == task_id and tgt in agents:
            return tgt
    return next(iter(agents), "")


def _order_agents(agent_ids: list[str], edges: list[dict]) -> list[str]:
    """Topologically order agents by their agent->agent edges (Kahn's algorithm).
    Falls back to insertion order if the edges contain a cycle."""
    from collections import deque

    aset = set(agent_ids)
    adj: dict[str, set[str]] = {a: set() for a in agent_ids}
    indeg: dict[str, int] = {a: 0 for a in agent_ids}
    for e in edges:
        s, t = e.get("source"), e.get("target")
        if s in aset and t in aset and t not in adj[s]:
            adj[s].add(t)
            indeg[t] += 1

    q = deque([a for a in agent_ids if indeg[a] == 0])
    order: list[str] = []
    while q:
        n = q.popleft()
        order.append(n)
        for m in adj[n]:
            indeg[m] -= 1
            if indeg[m] == 0:
                q.append(m)
    return order if len(order) == len(agent_ids) else agent_ids


def _direct_upstream(agent_ids: list[str], edges: list[dict]) -> dict[str, list[str]]:
    """Map each agent to its direct upstream (prerequisite) agents."""
    aset = set(agent_ids)
    up: dict[str, list[str]] = {a: [] for a in agent_ids}
    for e in edges:
        s, t = e.get("source"), e.get("target")
        if s in aset and t in aset and s not in up[t]:
            up[t].append(s)
    return up


def _stringify_step(step: Any) -> str:
    for attr in ("log", "text", "output", "result", "content"):
        val = getattr(step, attr, None)
        if isinstance(val, str) and val.strip():
            return val
    if isinstance(step, dict):
        return json.dumps(step)[:2000]
    return str(step)[:2000]


def _classify_step(text: str) -> tuple[str, str]:
    """Heuristically classify a CrewAI step log into our event taxonomy."""
    lowered = text.lower()
    if "action:" in lowered or "tool" in lowered and "input" in lowered:
        return "tool_call", text.strip()[:4000]
    if lowered.startswith("observation") or "tool output" in lowered:
        return "tool_result", text.strip()[:4000]
    return "thought", text.strip()[:4000]


# --------------------------------------------------------------------------- #
# Async entry point used by the API
# --------------------------------------------------------------------------- #


async def execute_run(run_id: str, graph: dict[str, Any], inputs: dict[str, Any]) -> None:
    """Run a crew end-to-end, persisting the result and streaming events."""
    loop = asyncio.get_running_loop()
    started = time.time()

    def emit(event: dict[str, Any]) -> None:
        # Called from the worker thread — hop back to the event loop safely.
        loop.call_soon_threadsafe(manager.publish, run_id, event)

    async with manager.semaphore:
        result: dict[str, Any] = {}
        error = ""
        status = "complete"
        try:
            result = await asyncio.to_thread(_run_crew_sync, graph, inputs, emit)
        except Exception as e:  # noqa: BLE001
            status = "failed"
            error = f"{type(e).__name__}: {e}"
            manager.publish(run_id, _event("error", content=error))

    duration = round(time.time() - started, 2)
    final_output = result.get("final_output", "")
    total_tokens = result.get("total_tokens", 0)
    token_usage = result.get("token_usage", {})

    manager.publish(
        run_id,
        _event(
            "run_complete",
            content=final_output[:8000],
            status=status,
            duration_seconds=duration,
            total_tokens=total_tokens,
        ),
    )

    # Persist final run state.
    _persist_run_result(
        run_id,
        status=status,
        duration=duration,
        total_tokens=total_tokens,
        token_usage=token_usage,
        final_output=final_output,
        error=error,
    )

    manager.finish(run_id)


def _persist_run_result(
    run_id: str,
    *,
    status: str,
    duration: float,
    total_tokens: int,
    token_usage: dict,
    final_output: str,
    error: str,
) -> None:
    db = SessionLocal()
    try:
        run = db.get(Run, run_id)
        if run is None:
            return
        run.status = status
        run.finished_at = datetime.now(timezone.utc)
        run.duration_seconds = duration
        run.total_tokens = total_tokens
        run.token_usage = json.dumps(token_usage)
        run.final_output = final_output
        run.error = error
        run.events = json.dumps(manager._buffers.get(run_id, []))
        db.add(run)
        db.commit()
    finally:
        db.close()
