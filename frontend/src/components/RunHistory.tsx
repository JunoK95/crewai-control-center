import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../lib/api";
import type { Run } from "../lib/types";
import { toast } from "../store/toastStore";

export function RunHistory() {
  const [runs, setRuns] = useState<Run[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [detail, setDetail] = useState<Run | null>(null);

  useEffect(() => {
    api.listRuns().then(setRuns).catch(() => toast.error("Failed to load run history"));
  }, []);

  const toggle = async (id: string) => {
    if (expanded === id) {
      setExpanded(null);
      return;
    }
    setExpanded(id);
    try {
      setDetail(await api.getRun(id));
    } catch {
      toast.error("Failed to load run detail");
    }
  };

  // Aggregate analytics
  const durationSeries = runs
    .slice()
    .reverse()
    .map((r, i) => ({ name: `#${i + 1}`, duration: r.duration_seconds }));
  const success = runs.filter((r) => r.status === "complete").length;
  const failed = runs.filter((r) => r.status === "failed").length;
  const pie = [
    { name: "success", value: success, fill: "#22c55e" },
    { name: "failed", value: failed, fill: "#ef4444" },
  ];

  return (
    <div className="p-6 overflow-y-auto h-full scrollbar-thin bg-slate-50 dark:bg-slate-900">
      <h2 className="text-lg font-semibold mb-4 text-slate-800 dark:text-slate-100">
        Run History & Analytics
      </h2>

      {/* Analytics dashboard */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
        <ChartCard title="Run duration over time">
          <ResponsiveContainer width="100%" height={180}>
            <LineChart data={durationSeries}>
              <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
              <XAxis dataKey="name" fontSize={11} />
              <YAxis fontSize={11} unit="s" />
              <Tooltip />
              <Line type="monotone" dataKey="duration" stroke="#3b82f6" strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Success / failure rate">
          <ResponsiveContainer width="100%" height={180}>
            <PieChart>
              <Pie data={pie} dataKey="value" nameKey="name" innerRadius={40} outerRadius={70} label>
                {pie.map((p) => (
                  <Cell key={p.name} fill={p.fill} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Tokens per run">
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={runs.slice(0, 10).reverse().map((r, i) => ({ name: `#${i + 1}`, tokens: r.total_tokens }))}>
              <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
              <XAxis dataKey="name" fontSize={11} />
              <YAxis fontSize={11} />
              <Tooltip />
              <Bar dataKey="tokens" fill="#f59e0b" />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* Run list */}
      <div className="space-y-2">
        {runs.length === 0 && <p className="text-sm text-slate-400">No runs yet.</p>}
        {runs.map((r) => (
          <div key={r.id} className="rounded-lg border dark:border-slate-700 bg-white dark:bg-slate-800">
            <button
              onClick={() => toggle(r.id)}
              className="w-full flex items-center gap-3 px-4 py-2.5 text-left"
            >
              <StatusDot status={r.status} />
              <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                {r.crew_name || "Crew"}
              </span>
              <span className="text-xs text-slate-400">
                {r.started_at ? new Date(r.started_at).toLocaleString() : ""}
              </span>
              <span className="ml-auto text-xs text-slate-400">
                {r.duration_seconds}s · {r.total_tokens} tok
              </span>
            </button>
            {expanded === r.id && detail && detail.id === r.id && (
              <RunDetail run={detail} />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function RunDetail({ run }: { run: Run }) {
  const exportMarkdown = () => {
    const md = buildMarkdown(run);
    const blob = new Blob([md], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `run-${run.id.slice(0, 8)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="px-4 pb-4 border-t dark:border-slate-700 pt-3 space-y-3">
      <div className="flex justify-between items-center">
        <span className="text-xs text-slate-400">Run {run.id.slice(0, 8)}</span>
        <button onClick={exportMarkdown} className="text-xs text-blue-500 hover:underline">
          ⬇ export markdown report
        </button>
      </div>
      {run.error && (
        <pre className="text-xs text-red-400 bg-red-500/10 rounded p-2 whitespace-pre-wrap">
          {run.error}
        </pre>
      )}
      <div>
        <div className="text-xs font-semibold text-slate-500 mb-1">Tokens per agent</div>
        <div className="flex flex-wrap gap-2">
          {Object.entries(run.token_usage).map(([id, u]) => (
            <span key={id} className="text-[11px] rounded bg-slate-100 dark:bg-slate-700 px-2 py-0.5">
              {u.role}: {u.tokens}
            </span>
          ))}
        </div>
      </div>
      <div>
        <div className="text-xs font-semibold text-slate-500 mb-1">Final output</div>
        <pre className="text-xs whitespace-pre-wrap bg-slate-100 dark:bg-slate-900 rounded p-2 max-h-60 overflow-auto scrollbar-thin">
          {run.final_output || "—"}
        </pre>
      </div>
    </div>
  );
}

function buildMarkdown(run: Run): string {
  const lines = [
    `# Run Report — ${run.crew_name}`,
    ``,
    `- **Run ID:** ${run.id}`,
    `- **Status:** ${run.status}`,
    `- **Started:** ${run.started_at}`,
    `- **Duration:** ${run.duration_seconds}s`,
    `- **Total tokens:** ${run.total_tokens}`,
    ``,
    `## Tokens per agent`,
    ...Object.values(run.token_usage).map((u) => `- ${u.role}: ${u.tokens}`),
    ``,
    `## Final output`,
    ``,
    run.final_output || "_(none)_",
  ];
  if (run.error) lines.push(``, `## Error`, "```", run.error, "```");
  return lines.join("\n");
}

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border dark:border-slate-700 bg-white dark:bg-slate-800 p-3">
      <div className="text-xs font-semibold text-slate-500 mb-2">{title}</div>
      {children}
    </div>
  );
}

function StatusDot({ status }: { status: string }) {
  const color =
    status === "complete" ? "bg-green-500" : status === "failed" ? "bg-red-500" : "bg-amber-500";
  return <span className={`w-2.5 h-2.5 rounded-full ${color}`} />;
}
