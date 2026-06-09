import { useEffect, useRef, useState } from "react";
import { AGENT_PRESETS } from "../lib/agentPresets";
import { useCrewStore } from "../store/crewStore";

// "+ Agent" split button: adds a blank worker, or one pre-filled from a preset
// covering the most common multi-agent roles.
export function AddAgentMenu() {
  const addAgent = useCrewStore((s) => s.addAgent);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, []);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        title="Add a worker — blank or from a preset"
        className="px-2.5 py-1 rounded-md text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
      >
        + Agent ▾
      </button>

      {open && (
        <div className="absolute z-50 mt-1 w-64 rounded-lg border bg-white dark:bg-slate-800 dark:border-slate-700 shadow-xl py-1 max-h-[70vh] overflow-y-auto scrollbar-thin">
          <button
            onClick={() => {
              addAgent();
              setOpen(false);
            }}
            className="w-full text-left px-3 py-1.5 text-sm hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
          >
            ＋ Blank agent
          </button>
          <div className="my-1 border-t dark:border-slate-700" />
          <div className="px-3 py-1 text-[10px] uppercase tracking-wide text-slate-400">
            Common roles
          </div>
          {AGENT_PRESETS.map((p) => (
            <button
              key={p.key}
              onClick={() => {
                addAgent({
                  role: p.role,
                  goal: p.goal,
                  backstory: p.backstory,
                  tools: p.tools ?? [],
                });
                setOpen(false);
              }}
              className="w-full text-left px-3 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              <div className="flex items-center gap-2">
                <span>{p.emoji}</span>
                <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  {p.label}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 ml-6 truncate">{p.summary}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
