import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { RotateCw, Settings } from "lucide-react";
import { Button } from "@/ui/Button/Button";
import { errorMessage, ipc } from "@/lib/ipc";
import type { ConnectionCheck, Host } from "@/lib/types";
import { hostsKey } from "./api";
import styles from "./StatusPanel.module.scss";

type HostStatus =
  | { state: "unknown" }
  | { state: "checking" }
  | { state: "online"; latencyMs: number }
  | { state: "offline"; error: string };

const DEFAULT_CONCURRENCY = 2;
const DEFAULT_REFRESH_INTERVAL_MS = 120_000; // 2 minutes

const STATUS_PANEL_STORAGE_KEY = "sashimi:status-panel";

interface StatusPanelConfig {
  concurrency: number;
  refreshIntervalMs: number;
}

function useStatusPanelConfig(): StatusPanelConfig {
  const stored = localStorage.getItem(STATUS_PANEL_STORAGE_KEY);
  let parsed: StatusPanelConfig;
  try {
    parsed = stored ? JSON.parse(stored) : {};
    if (typeof parsed.concurrency !== "number" || parsed.concurrency < 1) {
      parsed.concurrency = DEFAULT_CONCURRENCY;
    }
    if (
      typeof parsed.refreshIntervalMs !== "number" ||
      parsed.refreshIntervalMs < 1000
    ) {
      parsed.refreshIntervalMs = DEFAULT_REFRESH_INTERVAL_MS;
    }
  } catch {
    parsed = {
      concurrency: DEFAULT_CONCURRENCY,
      refreshIntervalMs: DEFAULT_REFRESH_INTERVAL_MS,
    };
  }
  // persist back the validated values
  try {
    localStorage.setItem(STATUS_PANEL_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // ignore storage errors
  }
  return parsed;
}

interface StatusPanelProps {
  hosts: Host[];
  onConfigure: (hostId: string) => void;
}

export function StatusPanel({ hosts, onConfigure }: StatusPanelProps) {
  const queryClient = useQueryClient();
  const [statuses, setStatuses] = useState<Record<string, HostStatus>>({});
  const [running, setRunning] = useState(false);
  const runningRef = useRef(false);

  const { concurrency, refreshIntervalMs } = useStatusPanelConfig();

  const update = useCallback((id: string, status: HostStatus) => {
    setStatuses((current) => ({ ...current, [id]: status }));
  }, []);

  const checkHost = useCallback(
    async (host: Host) => {
      update(host.id, { state: "checking" });
      try {
        const check = await ipc<ConnectionCheck>("check_host", { id: host.id });
        update(host.id, { state: "online", latencyMs: check.latency_ms });
      } catch (error) {
        update(host.id, { state: "offline", error: errorMessage(error) });
      }
    },
    [update],
  );

  const checkAll = useCallback(async () => {
    if (runningRef.current || hosts.length === 0) return;
    runningRef.current = true;
    setRunning(true);

    const queue = [...hosts];
    const workers = Array.from({
      length: Math.min(concurrency, queue.length),
    }, async () => {
      for (let host = queue.shift(); host; host = queue.shift()) {
        await checkHost(host);
      }
    });

    try {
      await Promise.all(workers);
    } finally {
      runningRef.current = false;
      setRunning(false);
      void queryClient.invalidateQueries({ queryKey: hostsKey });
    }
  }, [hosts, checkHost, queryClient, concurrency]);

  const checkAllRef = useRef(checkAll);
  useEffect(() => {
    checkAllRef.current = checkAll;
  }, [checkAll]);

  const hostIdsKey = useMemo(() => hosts.map((host) => host.id).join(","), [hosts]);


  useEffect(() => {
    if (!hostIdsKey) return;
    void checkAllRef.current();
    const timer = window.setInterval(() => {
      void checkAllRef.current();
    }, refreshIntervalMs);
    return () => window.clearInterval(timer);
  }, [hostIdsKey, refreshIntervalMs]);