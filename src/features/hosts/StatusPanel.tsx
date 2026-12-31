import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { RotateCw, Settings } from "lucide-react";
import { Badge } from "@/ui/Badge/Badge";
import { Button } from "@/ui/Button/Button";
import { errorMessage, ipc } from "@/lib/ipc";
import type { ConnectionCheck, Host } from "@/lib/types";
import { hostsKey, useAllPermissionRequests, useHostCapabilitiesMap } from "./api";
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

export function useStatusPanelConfig(): StatusPanelConfig {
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
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [statuses, setStatuses] = useState<Record<string, HostStatus>>({});
  const [running, setRunning] = useState(false);
  const runningRef = useRef(false);

  const { concurrency, refreshIntervalMs } = useStatusPanelConfig();
  const capabilities = useHostCapabilitiesMap(hosts);
  const pendingByHost = useAllPermissionRequests(hosts);
  const totalPending = [...pendingByHost.values()].reduce((sum, list) => sum + list.length, 0);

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
      void queryClient.invalidateQueries({ queryKey: ["host-capabilities"] });
      void queryClient.invalidateQueries({ queryKey: ["permission-requests"] });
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

  async function recheck(host: Host) {
    await checkHost(host);
    void queryClient.invalidateQueries({ queryKey: hostsKey });
    void queryClient.invalidateQueries({ queryKey: ["host-capabilities"] });
  }

  const summary = useMemo(() => {
    const values = Object.values(statuses);
    return {
      online: values.filter((status) => status.state === "online").length,
      offline: values.filter((status) => status.state === "offline").length,
      checking: values.filter((status) => status.state === "checking").length,
    };
  }, [statuses]);

  const summaryParts = [t("status.machines_count", { count: hosts.length })];
  if (summary.online > 0) summaryParts.push(t("status.online_count", { count: summary.online }));
  if (summary.offline > 0) {
    summaryParts.push(t("status.offline_count", { count: summary.offline }));
  }
  if (summary.checking > 0) {
    summaryParts.push(t("status.checking_count", { count: summary.checking }));
  }

  return (
    <aside className={styles.panel} aria-label={t("status.aria")}>
      <header className={styles.header}>
        <div>
          <h2 className={styles.title}>{t("status.title")}</h2>
          <p className={styles.summary}>{summaryParts.join(" · ")}</p>
        </div>
        <Button
          size="sm"
          onClick={() => void checkAll()}
          loading={running}
          disabled={hosts.length === 0}
        >
          {totalPending > 0
            ? `${t("requests.check")} · ${t("requests.pending_count", { count: totalPending })}`
            : t("status.check")}
        </Button>
      </header>

      {totalPending > 0 && (
        <div className={styles.requestBanner} role="status">
          {t("requests.title")} · {t("requests.pending_count", { count: totalPending })}
        </div>
      )}

      <div className={styles.list}>
        {hosts.length === 0 && <p className={styles.empty}>{t("status.empty")}</p>}
        {hosts.map((host) => {
          const status: HostStatus = statuses[host.id] ?? { state: "unknown" };
          const pendingCount = pendingByHost.get(host.id)?.length ?? 0;
          const caps = capabilities.get(host.id);
          const canSudo = caps !== undefined && caps.sudo !== "none";
          const canContainers = Boolean(
            caps?.docker_cli && (caps.docker_direct || canSudo),
          );
          return (
            <div
              key={host.id}
              className={`${styles.item} ${pendingCount > 0 ? styles.accentItem : ""}`}
            >
              <span className={`${styles.dot} ${styles[status.state]}`} aria-hidden="true" />
              <div className={styles.info}>
                <span className={styles.label}>{host.label}</span>
                <span
                  className={styles.meta}
                  title={status.state === "offline" ? status.error : undefined}
                >
                  {status.state === "online"
                    ? t("status.state_online", { latency: status.latencyMs })
                    : status.state === "offline"
                      ? t("status.state_offline")
                      : status.state === "checking"
                        ? t("status.state_checking")
                        : t("status.state_unknown")}
                </span>
                {(canSudo || canContainers || pendingCount > 0) && (
                  <div className={styles.badges}>
                    {canSudo && (
                      <Badge tone="accent">
                        {caps?.sudo === "temporary"
                          ? t("requests.sudo_temporary")
                          : caps?.sudo === "nopasswd"
                            ? t("capabilities.sudo_nopasswd")
                            : t("capabilities.sudo_password")}
                      </Badge>
                    )}
                    {canContainers && <Badge tone="accent">{t("capabilities.docker")}</Badge>}
                    {pendingCount > 0 && (
                      <Badge tone="warning">
                        {t("requests.pending_count", { count: pendingCount })}
                      </Badge>
                    )}
                  </div>
                )}
              </div>
              <button
                type="button"
                className={styles.recheck}
                title={status.state === "offline" ? status.error : t("status.recheck")}
                aria-label={t("status.recheck_label", { label: host.label })}
                onClick={() => void recheck(host)}
                disabled={status.state === "checking"}
              >
                <RotateCw size={13} aria-hidden="true" />
              </button>
              <button
                type="button"
                className={styles.recheck}
                title={t("status.configure")}
                aria-label={t("status.configure_label", { label: host.label })}
                onClick={() => onConfigure(host.id)}
              >
                <Settings size={13} aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
