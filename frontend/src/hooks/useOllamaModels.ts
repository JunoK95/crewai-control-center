import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import type { OllamaModel } from "../lib/types";

export function useOllamaModels() {
  const [models, setModels] = useState<OllamaModel[]>([]);
  const [reachable, setReachable] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);

  const scan = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.ollamaModels();
      setModels(res.models);
      setReachable(res.reachable);
    } catch {
      setReachable(false);
      setModels([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    scan();
  }, [scan]);

  return { models, reachable, loading, scan };
}
