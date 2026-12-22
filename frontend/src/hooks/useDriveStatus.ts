import { useCallback, useEffect, useRef, useState } from "react";
import { api, type DriveStatus } from "../api/client";

/**
 * Polls GET /api/disc/status: disc presence and kind, what the drive is
 * doing (idle / scanning / ripping), the running batch and the analysis
 * state. This is how a page opened mid-rip — after a reload, in another tab
 * or on another device — finds out a rip is running and attaches to it.
 *
 * Polling pauses while the tab is hidden and resumes with an immediate
 * refresh when it becomes visible again. Requests never overlap.
 */
export function useDriveStatus(intervalMs = 5000) {
  const [status, setStatus] = useState<DriveStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const mounted = useRef(true);

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const next = await api.discStatus();
      if (!mounted.current) return;
      setStatus(next);
      setError(null);
    } catch (err) {
      // Keep the last known state: a backend restart or a network blip
      // must not make the page forget a rip in progress.
      if (mounted.current) setError((err as Error).message);
    } finally {
      inFlight.current = false;
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, intervalMs);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
    return () => {
      mounted.current = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onVisible);
    };
  }, [refresh, intervalMs]);

  return { status, error, refresh };
}
