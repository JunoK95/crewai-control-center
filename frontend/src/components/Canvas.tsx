import { useCallback, useMemo, useState } from "react";
import ReactFlow, {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  type NodeMouseHandler,
} from "reactflow";
import "reactflow/dist/style.css";
import { useCrewStore } from "../store/crewStore";
import { AgentNode } from "./AgentNode";
import { TaskNode } from "./TaskNode";
import { DataNode } from "./DataNode";

interface ContextMenu {
  id: string;
  x: number;
  y: number;
}

// The interactive crew-design canvas.
export function Canvas() {
  const {
    nodes,
    edges,
    onNodesChange,
    onEdgesChange,
    onConnect,
    setSelected,
    duplicateNode,
    removeNode,
  } = useCrewStore();
  const [menu, setMenu] = useState<ContextMenu | null>(null);

  const nodeTypes = useMemo(
    () => ({ agent: AgentNode, task: TaskNode, data: DataNode }),
    [],
  );

  // Add directional arrowheads to every edge, color-coded by what they connect:
  //   • Agent → Agent  = sequence / run order (animated blue)
  //   • Agent → Task   = assignment           (amber)
  //   • Data  → *      = provides reference data (violet)
  const nodeKind = useMemo(() => {
    const m: Record<string, string | undefined> = {};
    for (const n of nodes) m[n.id] = n.type;
    return m;
  }, [nodes]);

  const edgesWithArrows = useMemo(
    () =>
      edges.map((e) => {
        const fromData = nodeKind[e.source] === "data";
        const toTask = nodeKind[e.target] === "task";
        const color = fromData ? "#8b5cf6" : toTask ? "#f59e0b" : "#3b82f6";
        return {
          ...e,
          animated: !fromData && !toTask, // only sequence edges animate
          style: { ...(e.style ?? {}), stroke: color, strokeWidth: 2 },
          markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18, color },
        };
      }),
    [edges, nodeKind],
  );

  const onNodeClick: NodeMouseHandler = useCallback(
    (_e, node) => setSelected(node.id),
    [setSelected],
  );

  const onNodeContextMenu: NodeMouseHandler = useCallback(
    (e, node) => {
      e.preventDefault();
      setSelected(node.id);
      setMenu({ id: node.id, x: e.clientX, y: e.clientY });
    },
    [setSelected],
  );

  return (
    <div className="w-full h-full relative" onClick={() => setMenu(null)}>
      <ReactFlow
        nodes={nodes}
        edges={edgesWithArrows}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeClick={onNodeClick}
        onNodeContextMenu={onNodeContextMenu}
        onPaneClick={() => setSelected(null)}
        fitView
        proOptions={{ hideAttribution: true }}
      >
        <Background gap={18} />
        <Controls />
        <MiniMap
          pannable
          zoomable
          nodeColor={(n) => (n.type === "task" ? "#f59e0b" : "#3b82f6")}
          className="!bg-slate-100 dark:!bg-slate-800"
        />
      </ReactFlow>

      {menu && (
        <div
          className="fixed z-50 w-44 rounded-md border bg-white dark:bg-slate-800 dark:border-slate-700 shadow-lg py-1 text-sm"
          style={{ top: menu.y, left: menu.x }}
        >
          <MenuItem onClick={() => duplicateNode(menu.id)}>Duplicate</MenuItem>
          <MenuItem onClick={() => setSelected(menu.id)}>Edit properties</MenuItem>
          <MenuItem danger onClick={() => removeNode(menu.id)}>
            Delete
          </MenuItem>
        </div>
      )}
    </div>
  );
}

function MenuItem({
  children,
  onClick,
  danger,
}: {
  children: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={`block w-full text-left px-3 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-700 ${
        danger ? "text-red-500" : "text-slate-700 dark:text-slate-200"
      }`}
    >
      {children}
    </button>
  );
}
