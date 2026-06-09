// Same-origin REST client. Dev uses Vite's proxy, prod uses nginx — so all
// paths are relative and no host is ever hardcoded.
import type { Crew, CrewGraph, OllamaModel, Provider, Run } from "./types";

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new Error(`${res.status}: ${text}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () =>
    req<{ status: string; db: string; ollama: string }>("/health"),

  listCrews: () => req<Crew[]>("/api/crews"),
  getCrew: (id: string) => req<Crew>(`/api/crews/${id}`),
  saveCrew: (name: string, description: string, graph: CrewGraph) =>
    req<Crew>("/api/crews", {
      method: "POST",
      body: JSON.stringify({ name, description, graph }),
    }),
  deleteCrew: (id: string) =>
    req<{ deleted: string }>(`/api/crews/${id}`, { method: "DELETE" }),

  startRun: (graph: CrewGraph, inputs: Record<string, unknown> = {}) =>
    req<Run>("/api/runs", {
      method: "POST",
      body: JSON.stringify({ graph, inputs }),
    }),
  listRuns: () => req<Run[]>("/api/runs"),
  getRun: (id: string) => req<Run>(`/api/runs/${id}`),

  ollamaModels: () =>
    req<{ reachable: boolean; models: OllamaModel[]; detail?: string }>(
      "/api/models/ollama",
    ),
  testProvider: (provider: Provider, model?: string) =>
    req<{ provider: string; reachable: boolean; detail: string }>(
      "/api/models/test",
      { method: "POST", body: JSON.stringify({ provider, model }) },
    ),
};
