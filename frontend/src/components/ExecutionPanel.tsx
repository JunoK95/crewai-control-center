import { useEffect, useRef } from "react";
import { useRunStore } from "../store/runStore";
import { useCrewStore } from "../store/crewStore";
import { useRunSocket } from "../hooks/useWebSocket";
import type { EventType, RunEvent } from "../lib/types";

const eventStyle: Record<string, { color: string; label: string }> = {
  thought: { color: "text-blue-400 border-blue-500/40", label: "THOUGHT" },
  tool_call: { color: "text-amber-400 border-amber-500/40", label: "TOOL CALL" },
  tool_result: { color: "text-green-400 border-green-500/40", label: "RESULT" },
  delegation: { color: "text-purple-400 border-purple-500/40", label: "DELEGATION" },
  task_start: { color: "text-slate-300 border-slate-500/40", label: "TASK START" },
  task_complete: { color: "text-green-400 border-green-500/40", label: "TASK DONE" },
  run_complete: { color: "text-green-300 border-green-500/60", label: "RUN COMPLETE" },
  error: { color: "text-red-400 border-red-500/50", label: "ERROR" },
};

// Maps an event onto the canvas node's highlight status.
function statusForEvent(type: EventType): "running" | "complete" | "failed" | null {
  if (type === "task_complete") return "complete";
  if (type === "error") return "failed";
  if (["thought", "tool_call", "tool_result", "task_start", "delegation"].includes(type))
    return "running";
  return null;
}

export function ExecutionPanel() {
  const { runId, phase, events, pushEvent } = useRunStore();
  const setNodeStatus = useCrewStore((s) => s.setNodeStatus);
  const logRef = useRef<HTMLDivElement>(null);

  // Stream events for the active run and reflect them onto the canvas.
  useRunSocket(runId, (event: RunEvent) => {
    pushEvent(event);
    if (event.agent_id) {
      const st = statusForEvent(event.type);
      if (st) setNodeStatus(event.agent_id, st);
    }
    // Light up the task node itself so its boundaries are visible on the canvas.
    const taskNodeId = event.metadata?.task_node_id as string | undefined;
    if (taskNodeId) {
      if (event.type === "task_start") setNodeStatus(taskNodeId, "running");
      else if (event.type === "task_complete") setNodeStatus(taskNodeId, "complete");
    }
  });

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [events.length]);

  const total = events.filter((e) => e.type === "task_start").length;
  const done = events.filter((e) => e.type === "task_complete").length;
  const pct = total ? Math.round((done / total) * 100) : phase === "complete" ? 100 : 0;

  return (
    <div className="flex flex-col h-full bg-slate-900 text-slate-100">
      <div className="px-4 py-2.5 border-b border-slate-700 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold">Execution</span>
          <PhaseBadge phase={phase} />
        </div>
        <span className="text-xs text-slate-400">{events.length} events</span>
      </div>

      {/* Progress bar */}
      <div className="px-4 pt-2">
        <div className="h-1.5 w-full rounded-full bg-slate-700 overflow-hidden">
          <div
            className={`h-full transition-all duration-500 ${
              phase === "failed" ? "bg-red-500" : "bg-green-500"
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="text-[10px] text-slate-500 mt-1">
          {done}/{total || "?"} tasks complete
        </div>
      </div>

      <div ref={logRef} className="flex-1 overflow-y-auto scrollbar-thin p-3 space-y-1.5 font-mono text-xs">
        {events.length === 0 && (
          <p className="text-slate-500">
            No events yet. Press <kbd className="px-1 bg-slate-700 rounded">⌘R</kbd> or “Run Crew”
            to start.
          </p>
        )}
        {events.map((e, i) => {
          // Task boundaries render as full-width dividers so the thoughts
          // belonging to each task are clearly bracketed.
          if (e.type === "task_start" || e.type === "task_complete") {
            const done = e.type === "task_complete";
            const line = done ? "bg-green-500/40" : "bg-amber-500/40";
            const text = done ? "text-green-400" : "text-amber-400";
            return (
              <div key={i} className="flex items-center gap-2 py-1 my-1 select-none">
                <span className={`h-px flex-1 ${line}`} />
                <span className={`text-[11px] font-bold tracking-wide ${text}`}>
                  {done ? "✓ END" : "▶ START"} · {e.content}
                </span>
                <span className={`h-px flex-1 ${line}`} />
              </div>
            );
          }
          const s = eventStyle[e.type] ?? eventStyle.thought;
          return (
            <div key={i} className={`border-l-2 pl-2 ${s.color}`}>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold opacity-80">{s.label}</span>
                {e.metadata?.role ? (
                  <span className="text-[10px] text-slate-400">@{String(e.metadata.role)}</span>
                ) : null}
                <span className="text-[9px] text-slate-600 ml-auto">
                  {e.timestamp ? new Date(e.timestamp).toLocaleTimeString() : ""}
                </span>
              </div>
              <pre className="whitespace-pre-wrap break-words text-slate-200/90 mt-0.5">
                {e.content}
              </pre>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PhaseBadge({ phase }: { phase: string }) {
  const map: Record<string, string> = {
    idle: "bg-slate-600",
    starting: "bg-amber-500 animate-pulse",
    running: "bg-amber-500 animate-pulse",
    complete: "bg-green-600",
    failed: "bg-red-600",
  };
  return (
    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${map[phase] ?? "bg-slate-600"}`}>
      {phase}
    </span>
  );
}
