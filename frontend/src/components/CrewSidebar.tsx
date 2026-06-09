import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { CREW_TEMPLATES, type CrewTemplate } from "../lib/crewTemplates";
import { useCrewStore } from "../store/crewStore";
import { useSavedCrews } from "../store/savedCrewsStore";
import { toast } from "../store/toastStore";

// Collapsible left rail listing saved crews (from the DB) and built-in example
// templates. Selecting one loads it onto the canvas.
export function CrewSidebar() {
  const { crews, loading, refresh } = useSavedCrews();
  const loadGraph = useCrewStore((s) => s.loadGraph);
  const resetCrew = useCrewStore((s) => s.resetCrew);
  const currentId = useCrewStore((s) => s.crewId);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const loadTemplate = (t: CrewTemplate) => {
    loadGraph({ ...t.graph, id: undefined }, t.name, t.description);
    toast.info(`Loaded "${t.name}" — Save to keep it`);
  };

  const loadSaved = async (id: string) => {
    try {
      const full = await api.getCrew(id);
      loadGraph(full.graph, full.name, full.description);
    } catch {
      toast.error("Could not load crew");
    }
  };

  const remove = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await api.deleteCrew(id);
      if (currentId === id) resetCrew();
      await refresh();
      toast.success("Crew deleted");
    } catch {
      toast.error("Delete failed");
    }
  };

  if (collapsed) {
    return (
      <div className="w-10 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col items-center py-2 gap-2">
        <button
          onClick={() => setCollapsed(false)}
          title="Expand crews panel"
          className="text-slate-500 hover:text-blue-500 text-lg"
        >
          »
        </button>
        <div className="rotate-90 origin-center whitespace-nowrap text-[10px] uppercase tracking-wide text-slate-400 mt-6">
          Crews ({crews.length})
        </div>
      </div>
    );
  }

  return (
    <div className="w-56 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col">
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-200 dark:border-slate-800">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Crews
        </span>
        <button
          onClick={() => setCollapsed(true)}
          title="Collapse"
          className="text-slate-400 hover:text-blue-500 text-sm"
        >
          «
        </button>
      </div>

      <div className="p-2">
        <button
          onClick={resetCrew}
          className="w-full text-left text-sm rounded-md px-2 py-1.5 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 font-medium"
        >
          ＋ New crew
        </button>
      </div>

      <div className="flex-1 overflow-y-auto scrollbar-thin px-2 pb-3 space-y-3">
        {/* Saved crews */}
        <Section
          title="Saved"
          right={
            <button
              onClick={() => refresh()}
              className="text-[11px] text-slate-400 hover:text-blue-500"
              title="Refresh"
            >
              {loading ? "…" : "⟳"}
            </button>
          }
        >
          {crews.length === 0 && (
            <p className="px-2 text-[11px] text-slate-400">
              None yet — build a crew and hit Save.
            </p>
          )}
          {crews.map((c) => (
            <Item
              key={c.id}
              active={currentId === c.id}
              title={c.name}
              subtitle={c.description}
              onClick={() => loadSaved(c.id)}
              onDelete={(e) => remove(c.id, e)}
            />
          ))}
        </Section>

        {/* Example templates */}
        <Section title="Examples">
          {CREW_TEMPLATES.map((t) => (
            <Item
              key={t.key}
              emoji={t.emoji}
              title={t.name}
              subtitle={t.description}
              onClick={() => loadTemplate(t)}
            />
          ))}
        </Section>
      </div>
    </div>
  );
}

function Section({
  title,
  right,
  children,
}: {
  title: string;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="flex items-center justify-between px-2 mb-1">
        <span className="text-[10px] uppercase tracking-wide text-slate-400">{title}</span>
        {right}
      </div>
      <div className="space-y-0.5">{children}</div>
    </div>
  );
}

function Item({
  emoji,
  title,
  subtitle,
  active,
  onClick,
  onDelete,
}: {
  emoji?: string;
  title: string;
  subtitle?: string;
  active?: boolean;
  onClick: () => void;
  onDelete?: (e: React.MouseEvent) => void;
}) {
  return (
    <div
      onClick={onClick}
      className={`group cursor-pointer rounded-md px-2 py-1.5 ${
        active
          ? "bg-blue-100 dark:bg-blue-900/40"
          : "hover:bg-slate-100 dark:hover:bg-slate-800"
      }`}
    >
      <div className="flex items-center gap-1.5">
        {emoji ? <span className="text-sm">{emoji}</span> : null}
        <span className="text-sm font-medium text-slate-700 dark:text-slate-200 truncate flex-1">
          {title}
        </span>
        {onDelete ? (
          <button
            onClick={onDelete}
            title="Delete"
            className="opacity-0 group-hover:opacity-100 text-red-400 hover:text-red-500 text-xs px-1"
          >
            ×
          </button>
        ) : null}
      </div>
      {subtitle ? (
        <p className="text-[10px] text-slate-400 line-clamp-2 ml-0.5">{subtitle}</p>
      ) : null}
    </div>
  );
}
