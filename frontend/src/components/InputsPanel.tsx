import { useEffect, useRef, useState } from "react";
import { useCrewStore } from "../store/crewStore";

// Popover for runtime variables. Each key becomes a {placeholder} that CrewAI
// interpolates into task descriptions when the crew runs.
export function InputsPanel() {
  const { inputs, addInput, updateInput, removeInput } = useCrewStore();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, []);

  const count = inputs.filter((i) => i.key.trim()).length;

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        title="Runtime variables interpolated into task instructions via {placeholders}"
        className="px-2.5 py-1 rounded-md text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
      >
        ⚙ Inputs{count ? ` (${count})` : ""} ▾
      </button>

      {open && (
        <div className="absolute z-50 mt-1 w-80 rounded-lg border bg-white dark:bg-slate-800 dark:border-slate-700 shadow-xl p-3">
          <p className="text-[11px] text-slate-400 mb-2">
            Reference these in a task as <code className="text-slate-300">{"{key}"}</code>. They're
            filled in when the crew runs.
          </p>
          <div className="space-y-2 max-h-64 overflow-y-auto scrollbar-thin">
            {inputs.length === 0 && (
              <p className="text-xs text-slate-500">No variables yet.</p>
            )}
            {inputs.map((inp, i) => (
              <div key={i} className="flex items-center gap-1.5">
                <input
                  value={inp.key}
                  onChange={(e) => updateInput(i, { key: e.target.value })}
                  placeholder="key"
                  className="w-24 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-2 py-1 text-xs font-mono"
                />
                <input
                  value={inp.value}
                  onChange={(e) => updateInput(i, { value: e.target.value })}
                  placeholder="value"
                  className="flex-1 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-2 py-1 text-xs"
                />
                <button
                  onClick={() => removeInput(i)}
                  className="text-red-500 hover:text-red-400 text-sm px-1"
                  title="Remove"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
          <button
            onClick={addInput}
            className="mt-2 text-xs text-blue-500 hover:underline"
          >
            + Add variable
          </button>
        </div>
      )}
    </div>
  );
}
