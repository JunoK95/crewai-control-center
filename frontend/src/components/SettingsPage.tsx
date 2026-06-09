import { useState } from "react";
import { api } from "../lib/api";
import type { Provider } from "../lib/types";
import { toast } from "../store/toastStore";

const PROVIDERS: { id: Provider; label: string; env: string }[] = [
  { id: "openai", label: "OpenAI", env: "OPENAI_API_KEY" },
  { id: "anthropic", label: "Anthropic", env: "ANTHROPIC_API_KEY" },
  { id: "groq", label: "Groq", env: "GROQ_API_KEY" },
  { id: "openrouter", label: "OpenRouter", env: "OPENROUTER_API_KEY" },
];

interface Props {
  theme: "dark" | "light";
  setTheme: (t: "dark" | "light") => void;
  streaming: boolean;
  setStreaming: (b: boolean) => void;
}

export function SettingsPage({ theme, setTheme, streaming, setStreaming }: Props) {
  const [results, setResults] = useState<Record<string, { ok: boolean; detail: string }>>({});
  const [testing, setTesting] = useState<string | null>(null);

  const test = async (provider: Provider) => {
    setTesting(provider);
    try {
      const res = await api.testProvider(provider);
      setResults((r) => ({ ...r, [provider]: { ok: res.reachable, detail: res.detail } }));
      res.reachable ? toast.success(`${provider} reachable`) : toast.error(`${provider}: ${res.detail}`);
    } catch (e) {
      setResults((r) => ({ ...r, [provider]: { ok: false, detail: String(e) } }));
    } finally {
      setTesting(null);
    }
  };

  return (
    <div className="p-6 overflow-y-auto h-full scrollbar-thin bg-slate-50 dark:bg-slate-900 max-w-3xl">
      <h2 className="text-lg font-semibold mb-1 text-slate-800 dark:text-slate-100">Settings</h2>
      <p className="text-sm text-slate-400 mb-6">
        API keys are read from the backend <code>.env</code> and are never stored in the database
        or sent to the browser. Use the connection test to confirm a provider is reachable.
      </p>

      <Section title="LLM providers">
        <div className="space-y-2">
          {PROVIDERS.map((p) => {
            const r = results[p.id];
            return (
              <div
                key={p.id}
                className="flex items-center gap-3 rounded-lg border dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3"
              >
                <div className="flex-1">
                  <div className="text-sm font-medium text-slate-700 dark:text-slate-200">{p.label}</div>
                  <div className="text-[11px] text-slate-400 font-mono">{p.env}</div>
                </div>
                {r && (
                  <span className={`text-xs ${r.ok ? "text-green-500" : "text-red-500"}`}>
                    {r.ok ? "● reachable" : `● ${r.detail.slice(0, 40)}`}
                  </span>
                )}
                <button
                  onClick={() => test(p.id)}
                  disabled={testing === p.id}
                  className="text-xs rounded-md border border-slate-300 dark:border-slate-600 px-3 py-1 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50"
                >
                  {testing === p.id ? "testing…" : "Test"}
                </button>
              </div>
            );
          })}
          <div className="flex items-center gap-3 rounded-lg border dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3">
            <div className="flex-1">
              <div className="text-sm font-medium text-slate-700 dark:text-slate-200">Ollama (local)</div>
              <div className="text-[11px] text-slate-400 font-mono">OLLAMA_BASE_URL</div>
            </div>
            {results.ollama && (
              <span className={`text-xs ${results.ollama.ok ? "text-green-500" : "text-red-500"}`}>
                {results.ollama.ok ? "● reachable" : "● unreachable"}
              </span>
            )}
            <button
              onClick={() => test("ollama")}
              className="text-xs rounded-md border border-slate-300 dark:border-slate-600 px-3 py-1 hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              Test
            </button>
          </div>
        </div>
      </Section>

      <Section title="Preferences">
        <div className="space-y-3">
          <Toggle
            label="Streaming mode"
            description="Stream agent thoughts live (off = batch results at the end)."
            checked={streaming}
            onChange={setStreaming}
          />
          <Toggle
            label="Dark theme"
            description="Toggle between dark and light appearance."
            checked={theme === "dark"}
            onChange={(b) => setTheme(b ? "dark" : "light")}
          />
        </div>
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-6">
      <h3 className="text-sm font-semibold text-slate-600 dark:text-slate-300 mb-2">{title}</h3>
      {children}
    </section>
  );
}

function Toggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (b: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-3 rounded-lg border dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 cursor-pointer">
      <div className="flex-1">
        <div className="text-sm font-medium text-slate-700 dark:text-slate-200">{label}</div>
        <div className="text-[11px] text-slate-400">{description}</div>
      </div>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="w-4 h-4" />
    </label>
  );
}
