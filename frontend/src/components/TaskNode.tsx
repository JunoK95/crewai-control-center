import { memo } from "react";
import { Handle, Position, type NodeProps } from "reactflow";
import type { NodeStatus, TaskData } from "../lib/types";

const statusBadge: Record<NodeStatus, { label: string; cls: string }> = {
  idle: { label: "pending", cls: "bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300" },
  pending: { label: "pending", cls: "bg-slate-200 text-slate-600 dark:bg-slate-700" },
  running: { label: "running", cls: "bg-amber-100 text-amber-700 animate-pulse" },
  complete: { label: "complete", cls: "bg-green-100 text-green-700" },
  failed: { label: "failed", cls: "bg-red-100 text-red-700" },
};

function TaskNodeImpl({ data, selected }: NodeProps<TaskData>) {
  const status = data.status ?? "idle";
  const badge = statusBadge[status];
  return (
    <div
      className={`w-52 rounded-xl border-2 border-dashed bg-amber-50/60 dark:bg-slate-800 border-amber-300 dark:border-amber-700/60 ${
        selected ? "outline outline-2 outline-amber-500" : ""
      }`}
    >
      <Handle type="target" position={Position.Top} className="!bg-amber-500" />
      <div className="px-3 py-2 flex items-center gap-2">
        <span>📋</span>
        <div className="min-w-0">
          <div className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
            {data.label}
          </div>
          <div className="text-[10px] uppercase tracking-wide text-amber-600 dark:text-amber-500/80">
            Task · job
          </div>
        </div>
      </div>
      <div className="px-3 pb-2">
        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
          {data.description}
        </p>
        <span
          className={`mt-2 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}
        >
          {badge.label}
        </span>
      </div>
      <Handle type="source" position={Position.Bottom} className="!bg-amber-500" />
    </div>
  );
}

export const TaskNode = memo(TaskNodeImpl);
