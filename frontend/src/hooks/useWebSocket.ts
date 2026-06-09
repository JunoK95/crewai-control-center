import { useEffect, useRef } from "react";
import type { RunEvent } from "../lib/types";

// Opens a WebSocket to /ws/runs/{runId} and forwards parsed events. Same-origin
// relative URL → works behind both the Vite dev proxy and nginx in prod.
export function useRunSocket(
  runId: string | null,
  onEvent: (event: RunEvent) => void,
) {
  const handlerRef = useRef(onEvent);
  handlerRef.current = onEvent;

  useEffect(() => {
    if (!runId) return;
    const proto = window.location.protocol === "https:" ? "wss" : "ws";
    const url = `${proto}://${window.location.host}/ws/runs/${runId}`;
    const ws = new WebSocket(url);

    ws.onmessage = (e) => {
      try {
        const data = JSON.parse(e.data) as RunEvent & { type: string };
        if (data.type === "stream_end") {
          ws.close();
          return;
        }
        handlerRef.current(data as RunEvent);
      } catch {
        /* ignore malformed frames */
      }
    };
    ws.onerror = () => {
      handlerRef.current({
        type: "error",
        agent_id: "",
        content: "WebSocket connection error",
        timestamp: new Date().toISOString(),
        metadata: {},
      });
    };

    return () => ws.close();
  }, [runId]);
}
