import { memo } from "react";
import { Handle, Position, type NodeProps } from "reactflow";
import type { DataData } from "../lib/types";

// A reference-data source. Connect it to an agent or task to feed its content
// into that worker's job at run time.
function DataNodeImpl({ data, selected }: NodeProps<DataData>) {
  const chars = data.content?.length ?? 0;
  const preview = (data.content || "").slice(0, 80);
  return (
    <div
      className={`w-52 rounded-xl border bg-violet-50/70 dark:bg-slate-800 border-violet-300 dark:border-violet-700/60 ${
        selected ? "outline outline-2 outline-violet-500" : ""
      }`}
    >
      <div className="px-3 py-2 flex items-center gap-2">
        <span>📄</span>
        <div className="min-w-0">
          <div className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
            {data.label}
          </div>
          <div className="text-[10px] uppercase tracking-wide text-violet-600 dark:text-violet-400/80">
            Data · context
          </div>
        </div>
      </div>
      <div className="px-3 pb-2">
        {data.fileName ? (
          <div className="text-[11px] text-slate-500 truncate">📎 {data.fileName}</div>
        ) : null}
        <p className="text-[11px] text-slate-400 line-clamp-2 mt-0.5">
          {preview || "Empty — add text or upload a file"}
          {chars > 80 ? "…" : ""}
        </p>
        <span className="mt-1 inline-block text-[10px] text-violet-500">
          {chars.toLocaleString()} chars
        </span>
      </div>
      {/* Data flows out to the agent/task it's connected to. */}
      <Handle type="source" position={Position.Right} className="!bg-violet-500" />
      <Handle type="source" position={Position.Top} className="!bg-violet-500" />
    </div>
  );
}

export const DataNode = memo(DataNodeImpl);
