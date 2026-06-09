import { create } from "zustand";
import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  type Connection,
  type Edge,
  type EdgeChange,
  type NodeChange,
} from "reactflow";
import type {
  AgentData,
  CrewGraph,
  CrewInput,
  DataData,
  FlowNode,
  TaskData,
} from "../lib/types";

let idCounter = 0;
const nid = (prefix: string) => `${prefix}_${Date.now()}_${idCounter++}`;

// Default starter crew — a concrete, self-contained two-stage pipeline:
// a Researcher gathers facts on a fixed topic, then a Writer turns them into a
// short article. Each agent has its own task node and the Researcher → Writer
// edge makes the Writer wait for and consume the research.
function starterGraph(): { nodes: FlowNode[]; edges: Edge[] } {
  const researcher: FlowNode = {
    id: "agent_researcher",
    type: "agent",
    position: { x: 80, y: 80 },
    data: {
      kind: "agent",
      role: "Researcher",
      goal: "Gather accurate, concise facts on the topic.",
      backstory: "You distill complex subjects into clear, verified bullet points.",
      model: "llama3",
      tools: [],
      allowDelegation: false,
      status: "idle",
    },
  };
  const writer: FlowNode = {
    id: "agent_writer",
    type: "agent",
    position: { x: 460, y: 80 },
    data: {
      kind: "agent",
      role: "Writer",
      goal: "Turn research into a polished short article.",
      backstory: "You write clear, engaging prose for a general audience.",
      model: "llama3",
      tools: [],
      allowDelegation: false,
      status: "idle",
    },
  };
  const researchTask: FlowNode = {
    id: "task_research",
    type: "task",
    position: { x: 80, y: 340 },
    data: {
      kind: "task",
      label: "Research",
      description:
        "List the 5 most important reasons software teams adopt TypeScript over plain JavaScript.",
      expectedOutput: "5 concise, accurate bullet points.",
      status: "idle",
    },
  };
  const writeTask: FlowNode = {
    id: "task_write",
    type: "task",
    position: { x: 460, y: 340 },
    data: {
      kind: "task",
      label: "Write",
      description:
        "Using the research, write a 3-paragraph article on why teams adopt TypeScript.",
      expectedOutput: "A polished 3-paragraph article in markdown.",
      status: "idle",
    },
  };
  return {
    nodes: [researcher, writer, researchTask, writeTask],
    edges: [
      // Dependency: Writer runs after Researcher and receives its output as context.
      {
        id: "e_research_write",
        source: "agent_researcher",
        target: "agent_writer",
        animated: true,
      },
      // Each task node is attached to the agent that performs it.
      { id: "e_researcher_task", source: "agent_researcher", target: "task_research" },
      { id: "e_writer_task", source: "agent_writer", target: "task_write" },
    ],
  };
}

interface CrewState {
  crewId?: string;
  crewName: string;
  description: string;
  nodes: FlowNode[];
  edges: Edge[];
  selectedNodeId: string | null;

  onNodesChange: (changes: NodeChange[]) => void;
  onEdgesChange: (changes: EdgeChange[]) => void;
  onConnect: (conn: Connection) => void;

  // Runtime variables interpolated into task instructions via {placeholders}.
  inputs: CrewInput[];

  setSelected: (id: string | null) => void;
  updateAgent: (id: string, patch: Partial<AgentData>) => void;
  updateTask: (id: string, patch: Partial<TaskData>) => void;
  updateData: (id: string, patch: Partial<DataData>) => void;
  setNodeStatus: (id: string, status: AgentData["status"]) => void;
  resetStatuses: () => void;

  addAgent: (preset?: Partial<AgentData>) => void;
  addTask: () => void;
  addData: () => void;
  duplicateNode: (id: string) => void;
  removeNode: (id: string) => void;

  addInput: () => void;
  updateInput: (index: number, patch: Partial<CrewInput>) => void;
  removeInput: (index: number) => void;
  inputsRecord: () => Record<string, string>;

  setCrewMeta: (meta: { crewName?: string; description?: string }) => void;
  loadGraph: (graph: CrewGraph, name: string, description: string) => void;
  resetCrew: () => void;
  exportGraph: () => CrewGraph;
}

export const useCrewStore = create<CrewState>((set, get) => ({
  crewId: undefined,
  crewName: "TypeScript Explainer",
  description: "Researcher gathers facts; Writer turns them into a short article.",
  ...starterGraph(),
  selectedNodeId: null,
  inputs: [],

  onNodesChange: (changes) =>
    set({ nodes: applyNodeChanges(changes, get().nodes) as FlowNode[] }),
  onEdgesChange: (changes) =>
    set({ edges: applyEdgeChanges(changes, get().edges) }),
  onConnect: (conn) => set({ edges: addEdge({ ...conn, animated: true }, get().edges) }),

  setSelected: (id) => set({ selectedNodeId: id }),

  updateAgent: (id, patch) =>
    set({
      nodes: get().nodes.map((n) =>
        n.id === id ? { ...n, data: { ...n.data, ...patch } } : n,
      ) as FlowNode[],
    }),
  updateTask: (id, patch) =>
    set({
      nodes: get().nodes.map((n) =>
        n.id === id ? { ...n, data: { ...n.data, ...patch } } : n,
      ) as FlowNode[],
    }),
  updateData: (id, patch) =>
    set({
      nodes: get().nodes.map((n) =>
        n.id === id ? { ...n, data: { ...n.data, ...patch } } : n,
      ) as FlowNode[],
    }),

  setNodeStatus: (id, status) =>
    set({
      nodes: get().nodes.map((n) =>
        n.id === id ? { ...n, data: { ...n.data, status } } : n,
      ) as FlowNode[],
    }),
  resetStatuses: () =>
    set({
      nodes: get().nodes.map((n) => ({
        ...n,
        data: { ...n.data, status: "idle" },
      })) as FlowNode[],
    }),

  addAgent: (preset) => {
    const id = nid("agent");
    const node: FlowNode = {
      id,
      type: "agent",
      position: { x: 200 + Math.random() * 200, y: 80 + Math.random() * 120 },
      data: {
        kind: "agent",
        role: preset?.role ?? "New Agent",
        goal: preset?.goal ?? "Describe what this agent should accomplish.",
        backstory: preset?.backstory ?? "An autonomous AI agent.",
        model: preset?.model ?? "llama3",
        tools: preset?.tools ?? [],
        allowDelegation: preset?.allowDelegation ?? false,
        status: "idle",
      },
    };
    set({ nodes: [...get().nodes, node], selectedNodeId: id });
  },
  addTask: () => {
    const id = nid("task");
    const node: FlowNode = {
      id,
      type: "task",
      position: { x: 260 + Math.random() * 200, y: 320 + Math.random() * 120 },
      data: {
        kind: "task",
        label: "New Task",
        description: "Describe the task.",
        expectedOutput: "Describe the expected result.",
        status: "idle",
      },
    };
    set({ nodes: [...get().nodes, node], selectedNodeId: id });
  },
  addData: () => {
    const id = nid("data");
    const node: FlowNode = {
      id,
      type: "data",
      position: { x: 60 + Math.random() * 160, y: 320 + Math.random() * 120 },
      data: {
        kind: "data",
        label: "Reference Data",
        sourceType: "text",
        content: "",
        status: "idle",
      },
    };
    set({ nodes: [...get().nodes, node], selectedNodeId: id });
  },
  duplicateNode: (id) => {
    const orig = get().nodes.find((n) => n.id === id);
    if (!orig) return;
    const newId = nid(orig.type ?? "agent");
    const copy: FlowNode = {
      ...orig,
      id: newId,
      position: { x: orig.position.x + 40, y: orig.position.y + 40 },
      data: { ...orig.data },
      selected: false,
    };
    set({ nodes: [...get().nodes, copy], selectedNodeId: newId });
  },
  removeNode: (id) =>
    set({
      nodes: get().nodes.filter((n) => n.id !== id),
      edges: get().edges.filter((e) => e.source !== id && e.target !== id),
      selectedNodeId: get().selectedNodeId === id ? null : get().selectedNodeId,
    }),

  addInput: () => set({ inputs: [...get().inputs, { key: "", value: "" }] }),
  updateInput: (index, patch) =>
    set({
      inputs: get().inputs.map((inp, i) => (i === index ? { ...inp, ...patch } : inp)),
    }),
  removeInput: (index) =>
    set({ inputs: get().inputs.filter((_, i) => i !== index) }),
  inputsRecord: () => {
    const rec: Record<string, string> = {};
    for (const { key, value } of get().inputs) {
      if (key.trim()) rec[key.trim()] = value;
    }
    return rec;
  },

  setCrewMeta: (meta) =>
    set({
      crewName: meta.crewName ?? get().crewName,
      description: meta.description ?? get().description,
    }),
  loadGraph: (graph, name, description) =>
    set({
      crewId: graph.id,
      nodes: (graph.nodes ?? []).map((n) => ({
        ...n,
        data: { ...n.data, status: "idle" },
      })) as FlowNode[],
      edges: graph.edges ?? [],
      inputs: graph.inputs ?? [],
      crewName: name,
      description,
      selectedNodeId: null,
    }),
  resetCrew: () =>
    set({
      crewId: undefined,
      crewName: "Untitled Crew",
      description: "",
      nodes: [],
      edges: [],
      inputs: [],
      selectedNodeId: null,
    }),
  exportGraph: () => ({
    id: get().crewId,
    nodes: get().nodes,
    edges: get().edges,
    inputs: get().inputs,
  }),
}));
