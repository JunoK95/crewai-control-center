import { useCallback, useEffect, useRef, useState } from "react";
import { Canvas } from "./components/Canvas";
import { AddAgentMenu } from "./components/AddAgentMenu";
import { CrewSidebar } from "./components/CrewSidebar";
import { InputsPanel } from "./components/InputsPanel";
import { Inspector } from "./components/Inspector";
import { ExecutionPanel } from "./components/ExecutionPanel";
import { RunHistory } from "./components/RunHistory";
import { SettingsPage } from "./components/SettingsPage";
import { ConnectionStatus } from "./components/ConnectionStatus";
import { Toasts } from "./components/Toasts";
import { api } from "./lib/api";
import { useCrewStore } from "./store/crewStore";
import { useRunStore } from "./store/runStore";
import { useSavedCrews } from "./store/savedCrewsStore";
import { toast } from "./store/toastStore";

type View = "builder" | "history" | "settings";

export default function App() {
  const [view, setView] = useState<View>("builder");
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [streaming, setStreaming] = useState(true);
  const [splitX, setSplitX] = useState(0.62); // canvas/execution split ratio
  const [showOnboarding, setShowOnboarding] = useState(
    () => !localStorage.getItem("onboarded"),
  );

  const crew = useCrewStore();
  const run = useRunStore();

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  // --- Run / Save actions ------------------------------------------------- //
  const startRun = useCallback(async () => {
    crew.resetStatuses();
    run.reset();
    try {
      const graph = crew.exportGraph();
      const started = await api.startRun(graph, crew.inputsRecord());
      run.startRun(started.id);
      toast.info("Run started");
    } catch (e) {
      toast.error(`Run failed to start: ${e}`);
    }
  }, [crew, run]);

  const saveCrew = useCallback(async () => {
    try {
      const saved = await api.saveCrew(crew.crewName, crew.description, crew.exportGraph());
      crew.loadGraph(saved.graph, saved.name, saved.description);
      await useSavedCrews.getState().refresh(); // keep the sidebar list in sync
      toast.success("Crew saved");
    } catch (e) {
      toast.error(`Save failed: ${e}`);
    }
  }, [crew]);

  // --- Keyboard shortcuts -------------------------------------------------- //
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "r") {
        e.preventDefault();
        startRun();
      } else if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveCrew();
      } else if (e.key === "Escape") {
        crew.setSelected(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [startRun, saveCrew, crew]);

  // --- Import / export JSON ------------------------------------------------ //
  const fileRef = useRef<HTMLInputElement>(null);
  const exportJson = () => {
    const data = { name: crew.crewName, description: crew.description, graph: crew.exportGraph() };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${crew.crewName.replace(/\s+/g, "-").toLowerCase() || "crew"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const importJson = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result));
        crew.loadGraph(data.graph, data.name ?? "Imported Crew", data.description ?? "");
        toast.success("Crew imported");
      } catch {
        toast.error("Invalid crew JSON");
      }
    };
    reader.readAsText(file);
  };

  // --- Split-pane drag ----------------------------------------------------- //
  const draggingRef = useRef(false);
  const onDragStart = () => (draggingRef.current = true);
  useEffect(() => {
    const move = (e: MouseEvent) => {
      if (!draggingRef.current) return;
      const ratio = Math.min(0.85, Math.max(0.3, e.clientX / window.innerWidth));
      setSplitX(ratio);
    };
    const up = () => (draggingRef.current = false);
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
  }, []);

  return (
    <div className="h-screen flex flex-col bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 min-w-[1280px]">
      {/* Top bar */}
      <header className="h-12 flex items-center gap-4 px-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <span className="font-semibold text-sm">⚙️ CrewAI Control Center</span>
        <nav className="flex gap-1 text-sm">
          {(["builder", "history", "settings"] as View[]).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={`px-3 py-1 rounded-md capitalize ${
                view === v
                  ? "bg-blue-500 text-white"
                  : "hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
              }`}
            >
              {v}
            </button>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <ConnectionStatus />
        </div>
      </header>

      {view === "builder" && (
        <>
          {/* Builder toolbar */}
          <div className="h-11 flex items-center gap-2 px-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <input
              value={crew.crewName}
              onChange={(e) => crew.setCrewMeta({ crewName: e.target.value })}
              className="text-sm font-medium bg-transparent border-b border-transparent focus:border-slate-400 outline-none w-48"
            />
            <div className="h-5 w-px bg-slate-300 dark:bg-slate-700" />
            <AddAgentMenu />
            <ToolbarBtn onClick={crew.addTask} title="Add a job — instructions for an agent to perform">
              + Task
            </ToolbarBtn>
            <ToolbarBtn onClick={crew.addData} title="Add reference data — text or a file an agent reads">
              + Data
            </ToolbarBtn>
            <InputsPanel />
            <div className="h-5 w-px bg-slate-300 dark:bg-slate-700" />
            <ToolbarBtn onClick={saveCrew}>💾 Save</ToolbarBtn>
            <ToolbarBtn onClick={exportJson}>⬆ Export</ToolbarBtn>
            <ToolbarBtn onClick={() => fileRef.current?.click()}>⬇ Import</ToolbarBtn>
            <input
              ref={fileRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => e.target.files?.[0] && importJson(e.target.files[0])}
            />
            <button
              onClick={startRun}
              disabled={run.phase === "running"}
              className="ml-auto px-4 py-1.5 rounded-md bg-green-600 hover:bg-green-500 text-white text-sm font-medium disabled:opacity-50"
            >
              {run.phase === "running" ? "● Running…" : "▶ Run Crew (⌘R)"}
            </button>
          </div>

          {/* Main split layout */}
          <div className="flex-1 flex overflow-hidden">
            <CrewSidebar />
            <div className="flex-1 flex overflow-hidden">
              <div style={{ width: `${splitX * 100}%` }} className="relative">
                <Canvas />
              </div>
              <div
                onMouseDown={onDragStart}
                className="w-1 cursor-col-resize bg-slate-200 dark:bg-slate-800 hover:bg-blue-500 transition-colors"
              />
              <div style={{ width: `${(1 - splitX) * 100 - 18}%` }} className="min-w-[280px]">
                <ExecutionPanel />
              </div>
              <div className="w-[300px] border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <Inspector />
              </div>
            </div>
          </div>
        </>
      )}

      {view === "history" && <RunHistory />}
      {view === "settings" && (
        <SettingsPage
          theme={theme}
          setTheme={setTheme}
          streaming={streaming}
          setStreaming={setStreaming}
        />
      )}

      {showOnboarding && view === "builder" && (
        <Onboarding
          onClose={() => {
            localStorage.setItem("onboarded", "1");
            setShowOnboarding(false);
          }}
        />
      )}
      <Toasts />
    </div>
  );
}

function ToolbarBtn({
  children,
  onClick,
  title,
}: {
  children: React.ReactNode;
  onClick: () => void;
  title?: string;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className="px-2.5 py-1 rounded-md text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
    >
      {children}
    </button>
  );
}

const STEPS = [
  "Welcome! This canvas is your crew. Each 🤖 node is an agent with its own model.",
  "Click an agent to edit its role, goal, and model in the right-hand inspector.",
  "Each agent can use a different model — local (Ollama) or remote (gpt-4o, claude, groq/…).",
  "Press ▶ Run Crew (⌘R) to execute. Watch thoughts stream live in the Execution panel.",
];

function Onboarding({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState(0);
  const last = step === STEPS.length - 1;
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/40">
      <div className="w-[420px] rounded-xl bg-white dark:bg-slate-800 p-6 shadow-2xl">
        <div className="text-xs text-blue-500 font-semibold mb-2">
          Getting started · {step + 1}/{STEPS.length}
        </div>
        <p className="text-sm text-slate-700 dark:text-slate-200">{STEPS[step]}</p>
        <div className="mt-5 flex justify-between">
          <button onClick={onClose} className="text-xs text-slate-400 hover:underline">
            Skip
          </button>
          <button
            onClick={() => (last ? onClose() : setStep((s) => s + 1))}
            className="px-4 py-1.5 rounded-md bg-blue-500 text-white text-sm"
          >
            {last ? "Got it" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
