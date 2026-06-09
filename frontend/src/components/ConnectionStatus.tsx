import { useEffect, useState } from "react";
import { api } from "../lib/api";

// Polls /health for backend + Ollama reachability and shows compact dots.
export function ConnectionStatus() {
  const [health, setHealth] = useState<{ backend: boolean; db: boolean; ollama: boolean }>({
    backend: false,
    db: false,
    ollama: false,
  });

  useEffect(() => {
    let active = true;
    const check = async () => {
      try {
        const h = await api.health();
        if (active)
          setHealth({ backend: true, db: h.db === "ok", ollama: h.ollama === "reachable" });
      } catch {
        if (active) setHealth({ backend: false, db: false, ollama: false });
      }
    };
    check();
    const t = setInterval(check, 8000);
    return () => {
      active = false;
      clearInterval(t);
    };
  }, []);

  return (
    <div className="flex items-center gap-3 text-[11px] text-slate-400">
      <Dot ok={health.backend} label="backend" />
      <Dot ok={health.db} label="db" />
      <Dot ok={health.ollama} label="ollama" />
    </div>
  );
}

function Dot({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className="flex items-center gap-1">
      <span className={`w-2 h-2 rounded-full ${ok ? "bg-green-500" : "bg-slate-500"}`} />
      {label}
    </span>
  );
}
