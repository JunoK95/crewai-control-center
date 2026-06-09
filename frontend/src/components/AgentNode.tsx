import { memo } from "react";
import { Handle, Position, type NodeProps } from "reactflow";
import type { AgentData, NodeStatus } from "../lib/types";

const statusRing: Record<NodeStatus, string> = {
  idle: "ring-slate-300 dark:ring-slate-600",
  pending: "ring-slate-400",
  running: "ring-amber-400 shadow-lg shadow-amber-400/40 animate-pulse",
  complete: "ring-green-500",
  failed: "ring-red-500",
};

function AgentNodeImpl({ data, selected }: NodeProps<AgentData>) {
  const status = data.status ?? "idle";
  return (
    <div
      className={`w-56 rounded-xl border bg-white dark:bg-slate-800 dark:border-slate-700 ring-2 ${
        statusRing[status]
      } ${selected ? "outline outline-2 outline-blue-500" : ""} transition-all`}
    >
      <Handle type="target" position={Position.Left} className="!bg-blue-500" />
      <div className="px-3 py-2 border-b dark:border-slate-700 flex items-center gap-2">
        <span className="text-lg">🤖</span>
        <div className="min-w-0">
          <div className="text-sm font-semibold truncate text-slate-800 dark:text-slate-100">
            {data.role}
          </div>
          <div className="text-[10px] uppercase tracking-wide text-slate-400">
            Agent · worker
          </div>
        </div>
      </div>
      <div className="px-3 py-2">
        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
          {data.goal}
        </p>
        <div className="mt-2 flex items-center justify-between">
          <span className="inline-flex items-center rounded-md bg-blue-50 dark:bg-blue-900/40 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:text-blue-300 max-w-[140px] truncate">
            {data.model || "no model"}
          </span>
          {status === "running" && (
            <span className="text-[10px] font-semibold text-amber-500">running…</span>
          )}
          {status === "complete" && (
            <span className="text-[10px] font-semibold text-green-500">done</span>
          )}
          {status === "failed" && (
            <span className="text-[10px] font-semibold text-red-500">failed</span>
          )}
        </div>
      </div>
      <Handle type="source" position={Position.Right} className="!bg-blue-500" />
      <Handle
        type="source"
        position={Position.Bottom}
        id="task"
        className="!bg-amber-500"
      />
    </div>
  );
}

export const AgentNode = memo(AgentNodeImpl);
