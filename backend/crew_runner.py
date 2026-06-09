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


_WEB_SEARCH_ALIASES = {"web_search", "web", "search", "serper", "duckduckgo", "ddg"}


def _build_tools(names: list[str]) -> list[Any]:
    """Map tool-name strings to CrewAI tool instances.

    ``web_search`` is a built-in, key-free tool (DuckDuckGo, Serper if a key is
    set). Other names resolve via the optional ``crewai_tools`` package. Unknown
    names yield no tool (the agent simply runs without it)."""
    names = [n.strip().lower() for n in (names or []) if n and n.strip()]
    if not names:
        return []

    tools: list[Any] = []
    remaining: list[str] = []
    added_web = False
    for n in names:
        if n in _WEB_SEARCH_ALIASES:
            if not added_web:
                from agent_tools import web_search  # built-in, no extra deps

                tools.append(web_search)
                added_web = True
        else:
            remaining.append(n)

    if remaining:
        try:
            import crewai_tools as ct

            registry = {
                "scrape": getattr(ct, "ScrapeWebsiteTool", None),
                "website": getattr(ct, "ScrapeWebsiteTool", None),
                "file_read": getattr(ct, "FileReadTool", None),
                "directory_read": getattr(ct, "DirectoryReadTool", None),
                "csv_search": getattr(ct, "CSVSearchTool", None),
            }
            for n in remaining:
                cls = registry.get(n)
                if cls is not None:
                    try:
                        tools.append(cls())
                    except Exception:  # noqa: BLE001 — tool may need a key/config
                        pass
        except Exception:  # noqa: BLE001 — crewai_tools is optional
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

    # ------------------------------------------------------------------ #
    # Task-centric build. Every task node becomes a CrewAI Task assigned to
    # its connected agent, so a single agent may own several tasks. Ordering
    # and data flow (incl. forks/joins) come from task->task edges; legacy
    # agent->agent edges expand to dependencies between those agents' tasks.
    # ------------------------------------------------------------------ #
    units: list[dict[str, Any]] = []
    agent_units: dict[str, list[str]] = {aid: [] for aid in agents}

    # One unit per task node...
    for tnode in task_nodes:
        aid = _task_agent_id(tnode["id"], edges, agents)
        if aid not in agents:
            aid = next(iter(agents))
        td = tnode.get("data", {}) or {}
        uid = tnode["id"]
        units.append(
            {
                "uid": uid,
                "agent_id": aid,
                "node_id": uid,
                "label": td.get("label") or meta[aid]["role"],
                "description": td.get("description") or meta[aid]["goal"],
                "expected": td.get("expectedOutput") or "A thorough, complete result.",
            }
        )
        agent_units[aid].append(uid)

    # ...plus a synthesized unit for any agent with no task node of its own.
    for aid in agents:
        if not agent_units[aid]:
            a = meta[aid]
            uid = f"__synth__{aid}"
            units.append(
                {
                    "uid": uid,
                    "agent_id": aid,
                    "node_id": "",
                    "label": a["role"],
                    "description": a["goal"],
                    "expected": "A thorough result fulfilling the agent's goal.",
                }
            )
            agent_units[aid].append(uid)

    unit_by_id = {u["uid"]: u for u in units}
    unit_ids = [u["uid"] for u in units]
    task_node_ids = {u["node_id"] for u in units if u["node_id"]}

    # Dependency graph among task units (deps[uid] = set of prerequisite uids).
    deps: dict[str, set[str]] = {uid: set() for uid in unit_ids}
    for e in edges:
        s, t = e.get("source"), e.get("target")
        if s in task_node_ids and t in task_node_ids and s != t:
            deps[t].add(s)  # explicit task -> task dependency (forks/joins)
        elif s in agents and t in agents:
            for su in agent_units.get(s, []):  # legacy agent -> agent edge
                for tu in agent_units.get(t, []):
                    if su != tu:
                        deps[tu].add(su)

    ordered = _toposort(unit_ids, deps)

    # Build the CrewAI Tasks in dependency order, wiring context + reference data.
    tasks: list[tuple[Any, str, str, str]] = []  # (task, agent_id, label, node_id)
    task_by_uid: dict[str, Any] = {}
    for uid in ordered:
        u = unit_by_id[uid]
        description = u["description"]

        # Inject reference data attached to this task node and/or its agent.
        refs: list[tuple[str, str]] = []
        seen: set[tuple[str, str]] = set()
        for key in (u["agent_id"], u["node_id"]):
            for label, content in data_by_target.get(key, []):
                if (label, content) not in seen:
                    seen.add((label, content))
                    refs.append((label, content))
        if refs:
            block = "\n\n".join(f"### Reference: {label}\n{content}" for label, content in refs)
            description = (
                f"{description}\n\n"
                f"Use the following reference material to complete the task:\n\n{block}"
            )

        ctx = [task_by_uid[d] for d in deps[uid] if d in task_by_uid]
        task_kwargs: dict[str, Any] = {
            "description": description,
            "expected_output": u["expected"],
            "agent": agents[u["agent_id"]],
        }
        if ctx:
            task_kwargs["context"] = ctx
        t = Task(**task_kwargs)
        task_by_uid[uid] = t
        tasks.append((t, u["agent_id"], u["label"], u["node_id"]))

    for _, agent_id, label, node_id in tasks:
        emit(_event("task_start", agent_id=agent_id, content=label, task_node_id=node_id))

    crew = Crew(
        agents=list(agents.values()),
        tasks=[t for t, _, _, _ in tasks],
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

    for _, agent_id, label, node_id in tasks:
        emit(_event("task_complete", agent_id=agent_id, content=label, task_node_id=node_id))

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


def _toposort(ids: list[str], deps: dict[str, set[str]]) -> list[str]:
    """Order ids so each comes after its prerequisites (``deps[id]`` = prereqs),
    using Kahn's algorithm. Falls back to the input order if there's a cycle."""
    from collections import deque

    indeg = {i: len(deps.get(i, set())) for i in ids}
    adj: dict[str, list[str]] = {i: [] for i in ids}
    for i in ids:
        for p in deps.get(i, set()):
            if p in adj:
                adj[p].append(i)

    q = deque([i for i in ids if indeg[i] == 0])
    out: list[str] = []
    while q:
        n = q.popleft()
        out.append(n)
        for m in adj[n]:
            indeg[m] -= 1
            if indeg[m] == 0:
                q.append(m)
    return out if len(out) == len(ids) else ids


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
