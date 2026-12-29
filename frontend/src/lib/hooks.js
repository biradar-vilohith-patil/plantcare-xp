import { useCallback, useEffect, useState } from "react";
import { apiGet } from "./api";

export function useApi(path, { enabled = true } = {}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(Boolean(enabled));
  const [error, setError] = useState(null);

  const reload = useCallback(async () => {
    if (!enabled || !path) return;
    setLoading(true);
    setError(null);
    try {
      const result = await apiGet(path);
      setData(result);
    } catch (err) {
      setError(err?.message || "Request failed");
    } finally {
      setLoading(false);
    }
  }, [path, enabled]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { data, loading, error, reload, setData };
}

export function usePolling(callback, intervalMs, enabled = true) {
  useEffect(() => {
    if (!enabled || !intervalMs) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") callback();
    }, intervalMs);
    return () => clearInterval(timer);
  }, [callback, intervalMs, enabled]);
}