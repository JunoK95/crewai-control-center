import type { Node, Edge } from "reactflow";

export interface AgentData {
  kind: "agent";
  role: string;
  goal: string;
  backstory: string;
  model: string;
  tools: string[];
  allowDelegation: boolean;
  // Execution-time UI state (not persisted to the crew graph).
  status?: NodeStatus;
}

export interface TaskData {
  kind: "task";
  label: string;
  description: string;
  expectedOutput: string;
  status?: NodeStatus;
}

// Reference data made available to connected agents/tasks. `content` always
// holds plain text — file uploads (txt/csv/md/json/pdf) are extracted to text
// in the browser, so the data travels inside the exportable crew JSON.
export interface DataData {
  kind: "data";
  label: string;
  sourceType: "text" | "file";
  content: string;
  fileName?: string;
  status?: NodeStatus;
}

export type NodeStatus = "idle" | "pending" | "running" | "complete" | "failed";

export type AgentNode = Node<AgentData, "agent">;
export type TaskNode = Node<TaskData, "task">;
export type DataNode = Node<DataData, "data">;
export type FlowNode = Node<AgentData | TaskData | DataData>;

export interface CrewInput {
  key: string;
  value: string;
}

export interface CrewGraph {
  id?: string;
  nodes: FlowNode[];
  edges: Edge[];
  // Runtime variables interpolated into task instructions via {placeholders}.
  inputs?: CrewInput[];
}

export interface Crew {
  id: string;
  name: string;
  description: string;
  graph: CrewGraph;
  created_at?: string;
  updated_at?: string;
}

export type EventType =
  | "thought"
  | "tool_call"
  | "tool_result"
  | "delegation"
  | "task_start"
  | "task_complete"
  | "run_complete"
  | "error"
  | "stream_end";

export interface RunEvent {
  type: EventType;
  agent_id: string;
  content: string;
  timestamp: string;
  metadata: Record<string, unknown>;
}

export interface Run {
  id: string;
  crew_id: string | null;
  crew_name: string;
  status: "running" | "complete" | "failed";
  started_at: string | null;
  finished_at: string | null;
  duration_seconds: number;
  total_tokens: number;
  token_usage: Record<string, { role: string; tokens: number }>;
  final_output: string;
  error: string;
  events?: RunEvent[];
}

export interface OllamaModel {
  name: string;
  size: number;
  quantization: string;
  parameter_size: string;
  family: string;
  modified_at: string;
}

export type Provider = "openai" | "anthropic" | "groq" | "openrouter" | "ollama";
