import { useRef, useState } from "react";
import { useCrewStore } from "../store/crewStore";
import type { AgentData, DataData, TaskData } from "../lib/types";
import { extractText } from "../lib/fileExtract";
import { ModelSelector } from "./ModelSelector";

// Right-hand inline editor for the currently selected node.
export function Inspector() {
  const {
    nodes,
    selectedNodeId,
    updateAgent,
    updateTask,
    updateData,
    removeNode,
    duplicateNode,
  } = useCrewStore();
  const node = nodes.find((n) => n.id === selectedNodeId);

  if (!node) {
    return (
      <div className="p-4 text-sm text-slate-400 space-y-3">
        <p>Select a node to edit it, or add one from the toolbar.</p>
        <div className="space-y-1.5 text-xs">
          <p>
            <span className="font-semibold text-blue-400">🤖 Agent</span> — a{" "}
            <span className="font-medium">worker</span> (who does the work): a persona + model.
          </p>
          <p>
            <span className="font-semibold text-amber-400">📋 Task</span> — a{" "}
            <span className="font-medium">job</span> (what work to do): instructions + expected output.
          </p>
          <p>
            <span className="font-semibold text-violet-400">📄 Data</span> — a{" "}
            <span className="font-medium">reference source</span>: text or a file the agent reads.
          </p>
          <p className="text-slate-500">
            Connect an agent to a task to assign it; agent → agent sets run order; data → agent
            feeds reference material.
          </p>
        </div>
      </div>
    );
  }

  const kind = node.data.kind;
  const head =
    kind === "task"
      ? { title: "📋 Task", sub: "A job — what work to do", cls: "text-amber-500" }
      : kind === "data"
        ? { title: "📄 Data", sub: "Reference material for connected agents", cls: "text-violet-500" }
        : { title: "🤖 Agent", sub: "A worker — who does the work", cls: "text-blue-500" };

  const field =
    "w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-2 py-1.5 text-sm";
  const labelCls = "text-xs font-medium text-slate-500";

  return (
    <div className="p-4 space-y-3 overflow-y-auto scrollbar-thin h-full">
      <div className="flex items-start justify-between">
        <div>
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            {head.title}
          </h3>
          <p className={`text-[11px] ${head.cls}`}>{head.sub}</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => duplicateNode(node.id)}
            className="text-[11px] text-slate-500 hover:text-blue-500"
          >
            duplicate
          </button>
          <button
            onClick={() => removeNode(node.id)}
            className="text-[11px] text-red-500 hover:underline"
          >
            delete
          </button>
        </div>
      </div>

      {node.data.kind === "agent" ? (
        <AgentForm
          id={node.id}
          data={node.data}
          onChange={(p) => updateAgent(node.id, p)}
          field={field}
          labelCls={labelCls}
        />
      ) : node.data.kind === "data" ? (
        <DataForm
          data={node.data}
          onChange={(p) => updateData(node.id, p)}
          field={field}
          labelCls={labelCls}
        />
      ) : (
        <TaskForm
          id={node.id}
          data={node.data}
          onChange={(p) => updateTask(node.id, p)}
          field={field}
          labelCls={labelCls}
        />
      )}
    </div>
  );
}

function AgentForm({
  data,
  onChange,
  field,
  labelCls,
}: {
  id: string;
  data: AgentData;
  onChange: (p: Partial<AgentData>) => void;
  field: string;
  labelCls: string;
}) {
  return (
    <>
      <div>
        <label className={labelCls}>Role — the worker's title</label>
        <input
          className={field}
          value={data.role}
          onChange={(e) => onChange({ role: e.target.value })}
          placeholder="e.g. Senior Researcher"
        />
      </div>
      <div>
        <label className={labelCls}>Goal — its standing purpose (every job)</label>
        <textarea
          className={field}
          rows={2}
          value={data.goal}
          onChange={(e) => onChange({ goal: e.target.value })}
          placeholder="e.g. Gather accurate, concise facts on the topic."
        />
      </div>
      <div>
        <label className={labelCls}>Backstory — persona that shapes its style</label>
        <textarea
          className={field}
          rows={3}
          value={data.backstory}
          onChange={(e) => onChange({ backstory: e.target.value })}
          placeholder="e.g. You distill complex subjects into clear, verified bullet points."
        />
      </div>
      <ModelSelector value={data.model} onChange={(model) => onChange({ model })} />
      <div>
        <label className={labelCls}>Tools (comma-separated)</label>
        <input
          className={field}
          value={data.tools.join(", ")}
          onChange={(e) =>
            onChange({ tools: e.target.value.split(",").map((t) => t.trim()).filter(Boolean) })
          }
          placeholder="e.g. web_search, calculator"
        />
      </div>
      <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
        <input
          type="checkbox"
          checked={data.allowDelegation}
          onChange={(e) => onChange({ allowDelegation: e.target.checked })}
        />
        Allow delegation to other agents
      </label>
    </>
  );
}

function TaskForm({
  data,
  onChange,
  field,
  labelCls,
}: {
  id: string;
  data: TaskData;
  onChange: (p: Partial<TaskData>) => void;
  field: string;
  labelCls: string;
}) {
  return (
    <>
      <div>
        <label className={labelCls}>Label — short name for this job</label>
        <input
          className={field}
          value={data.label}
          onChange={(e) => onChange({ label: e.target.value })}
          placeholder="e.g. Research"
        />
      </div>
      <div>
        <label className={labelCls}>Description — the instructions</label>
        <textarea
          className={field}
          rows={3}
          value={data.description}
          onChange={(e) => onChange({ description: e.target.value })}
          placeholder="e.g. List the 5 most important reasons teams adopt TypeScript."
        />
      </div>
      <div>
        <label className={labelCls}>Expected output — what "done" looks like</label>
        <textarea
          className={field}
          rows={2}
          value={data.expectedOutput}
          onChange={(e) => onChange({ expectedOutput: e.target.value })}
          placeholder="e.g. 5 concise, accurate bullet points."
        />
      </div>
      <p className="text-[11px] text-slate-400">
        Drag from an agent's bottom handle to this task to assign the worker who performs it.
      </p>
    </>
  );
}

function DataForm({
  data,
  onChange,
  field,
  labelCls,
}: {
  data: DataData;
  onChange: (p: Partial<DataData>) => void;
  field: string;
  labelCls: string;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const onFile = async (file: File) => {
    setLoading(true);
    setError("");
    try {
      const text = await extractText(file);
      onChange({ content: text, fileName: file.name, sourceType: "file" });
    } catch (e) {
      setError(`Could not read file: ${e}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <div>
        <label className={labelCls}>Label — name for this source</label>
        <input
          className={field}
          value={data.label}
          onChange={(e) => onChange({ label: e.target.value })}
          placeholder="e.g. Brand guidelines"
        />
      </div>

      <div>
        <label className={labelCls}>Upload a file (txt, md, csv, json, pdf)</label>
        <input
          ref={fileRef}
          type="file"
          accept=".txt,.md,.markdown,.csv,.tsv,.json,.log,.yaml,.yml,.html,.xml,.pdf"
          className="hidden"
          onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])}
        />
        <div className="flex items-center gap-2">
          <button
            onClick={() => fileRef.current?.click()}
            className="text-xs rounded-md border border-slate-300 dark:border-slate-600 px-3 py-1 hover:bg-slate-100 dark:hover:bg-slate-700"
          >
            {loading ? "reading…" : "Choose file"}
          </button>
          {data.fileName ? (
            <span className="text-[11px] text-slate-500 truncate">📎 {data.fileName}</span>
          ) : null}
        </div>
        {error ? <p className="text-[11px] text-red-500 mt-1">{error}</p> : null}
      </div>

      <div>
        <label className={labelCls}>
          Content {data.fileName ? "(extracted — editable)" : "(or paste text directly)"}
        </label>
        <textarea
          className={`${field} font-mono`}
          rows={8}
          value={data.content}
          onChange={(e) => onChange({ content: e.target.value, sourceType: "text" })}
          placeholder="Paste reference text here, or upload a file above."
        />
        <p className="text-[10px] text-slate-400 mt-1">
          {data.content.length.toLocaleString()} characters · injected into connected agents' tasks
          at run time.
        </p>
      </div>

      <p className="text-[11px] text-slate-400">
        Drag from this node's right/top handle to an agent or task to feed it this material.
      </p>
    </>
  );
}
