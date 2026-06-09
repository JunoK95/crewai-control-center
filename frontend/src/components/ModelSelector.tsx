import { useOllamaModels } from "../hooks/useOllamaModels";

interface Props {
  value: string;
  onChange: (model: string) => void;
}

// Combines an Ollama-populated dropdown with a free-text field for any
// LiteLLM-compatible model string (gpt-4o, claude-..., groq/...).
export function ModelSelector({ value, onChange }: Props) {
  const { models, reachable, loading, scan } = useOllamaModels();

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <label className="text-xs font-medium text-slate-500">Model</label>
        <button
          onClick={scan}
          className="text-[11px] text-blue-500 hover:underline disabled:opacity-50"
          disabled={loading}
        >
          {loading ? "scanning…" : "⟳ scan ollama"}
        </button>
      </div>

      <select
        value={models.some((m) => m.name === value) ? value : ""}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        className="w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-2 py-1.5 text-sm"
      >
        <option value="">
          {reachable === false
            ? "Ollama unreachable — type below"
            : models.length
              ? "— pick a local model —"
              : "no local models"}
        </option>
        {models.map((m) => (
          <option key={m.name} value={m.name}>
            {m.name} {m.parameter_size ? `(${m.parameter_size})` : ""}
          </option>
        ))}
      </select>

      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="or any LiteLLM model: gpt-4o, claude-sonnet-4-20250514, groq/llama3-70b"
        className="w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-2 py-1.5 text-sm font-mono"
      />
    </div>
  );
}
