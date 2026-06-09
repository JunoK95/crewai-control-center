import { create } from "zustand";
import type { RunEvent } from "../lib/types";

export type RunPhase = "idle" | "starting" | "running" | "complete" | "failed";

interface RunState {
  runId: string | null;
  phase: RunPhase;
  events: RunEvent[];
  activeAgentId: string | null;
  finalOutput: string;
  totalTokens: number;

  startRun: (runId: string) => void;
  pushEvent: (event: RunEvent) => void;
  endRun: (phase: "complete" | "failed") => void;
  reset: () => void;
}

export const useRunStore = create<RunState>((set, get) => ({
  runId: null,
  phase: "idle",
  events: [],
  activeAgentId: null,
  finalOutput: "",
  totalTokens: 0,

  startRun: (runId) =>
    set({
      runId,
      phase: "running",
      events: [],
      activeAgentId: null,
      finalOutput: "",
      totalTokens: 0,
    }),

  pushEvent: (event) => {
    const patch: Partial<RunState> = { events: [...get().events, event] };
    if (event.agent_id) patch.activeAgentId = event.agent_id;
    if (event.type === "run_complete") {
      patch.finalOutput = event.content;
      patch.totalTokens = Number(event.metadata?.total_tokens ?? 0);
      patch.phase = event.metadata?.status === "failed" ? "failed" : "complete";
      patch.activeAgentId = null;
    }
    if (event.type === "error") patch.phase = "failed";
    set(patch);
  },

  endRun: (phase) => set({ phase, activeAgentId: null }),
  reset: () =>
    set({
      runId: null,
      phase: "idle",
      events: [],
      activeAgentId: null,
      finalOutput: "",
      totalTokens: 0,
    }),
}));
