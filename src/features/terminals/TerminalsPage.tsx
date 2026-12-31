import { useCallback, useEffect, useState } from "react";
import { Terminal as TerminalIcon, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/ui/Button/Button";
import { useHostCapabilitiesMap, useHosts } from "@/features/hosts/api";
import { errorMessage } from "@/lib/ipc";
import { useSpawnTerminal, useTerminals, useCloseTerminal } from "./api";
import { Terminal } from "./Terminal";
import styles from "./TerminalsPage.module.scss";

interface TerminalTabState {
  id: string;
  label: string;
  type: "local" | "ssh";
}

export function TerminalsPage() {
  const { t } = useTranslation();
  const { data: hosts } = useHosts();
  const capabilities = useHostCapabilitiesMap(hosts ?? []);
  const sshHosts = (hosts ?? []).filter(
    (host) =>
      capabilities.get(host.id)?.sudo !== undefined &&
      capabilities.get(host.id)?.sudo !== "none",
  );
  const [selectedHostId, setSelectedHostId] = useState("");
  const effectiveHostId = sshHosts.some((host) => host.id === selectedHostId)
    ? selectedHostId
    : (sshHosts[0]?.id ?? "");
  const { data: terminals = [], refetch } = useTerminals();
  const spawnTerminal = useSpawnTerminal();
  const closeTerminal = useCloseTerminal();

  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [openTabs, setOpenTabs] = useState<TerminalTabState[]>([]);
  const [spawnError, setSpawnError] = useState<string | null>(null);

  const activeTerminal = openTabs.find((tab) => tab.id === activeTabId);

  const handleAddTab = useCallback(
    (id: string, label: string, type: "local" | "ssh") => {
      setOpenTabs((prev) => {
        if (prev.some((tab) => tab.id === id)) return prev;
        return [...prev, { id, label, type }];
      });
    },
    [],
  );

  const handleSpawnLocal = useCallback(async () => {
    setSpawnError(null);
    try {
      const session = await spawnTerminal.mutateAsync({ type: "local" });
      handleAddTab(session.id, session.label, session.type as "local" | "ssh");
      setActiveTabId(session.id);
      await refetch();
    } catch (error) {
      setSpawnError(errorMessage(error));
    }
  }, [spawnTerminal, refetch, handleAddTab]);

  const handleSpawnSsh = useCallback(
    async (hostId: string) => {
      setSpawnError(null);
      try {
        const session = await spawnTerminal.mutateAsync({
          type: "ssh",
          hostId,
        });
        handleAddTab(
          session.id,
          session.label,
          session.type as "local" | "ssh",
        );
        setActiveTabId(session.id);
        await refetch();
      } catch (error) {
        setSpawnError(errorMessage(error));
      }
    },
    [spawnTerminal, refetch, handleAddTab],
  );

  const handleCloseTab = useCallback(
    async (id: string) => {
      try {
        await closeTerminal.mutateAsync({ sessionId: id });
      } catch {
        // the tab is still removed locally even if the backend session is gone
      }
      setOpenTabs((prev) => {
        const next = prev.filter((tab) => tab.id !== id);
        if (activeTabId === id) {
          setActiveTabId(next.length > 0 ? next[0].id : null);
        }
        return next;
      });
    },
    [activeTabId, closeTerminal],
  );

  const handleTabClick = useCallback((id: string) => {
    setActiveTabId(id);
  }, []);

  useEffect(() => {
    for (const session of terminals) {
      handleAddTab(session.id, session.label, session.type as "local" | "ssh");
    }
    if (terminals.length > 0 && !activeTabId) {
      setActiveTabId(terminals[0].id);
    }
  }, [terminals, activeTabId, handleAddTab]);

  return (
    <div className={styles.wrapper}>
      <header className={styles.header}>
        <h1 className={styles.headerTitle}>
          <TerminalIcon size={16} aria-hidden="true" />
          {t("nav.terminals")}
        </h1>
        <Button
          size="sm"
          variant="ghost"
          onClick={handleSpawnLocal}
          disabled={spawnTerminal.isPending}
        >
          <Plus size={13} aria-hidden="true" />
          {t("terminals.new_local")}
        </Button>
        {sshHosts.length > 0 ? (
          <div
            className={styles.spawnControls}
            title={t("capabilities.terminal_admin_only")}
          >
            <select
              className={styles.hostSelect}
              value={effectiveHostId}
              onChange={(event) => setSelectedHostId(event.target.value)}
              aria-label={t("capabilities.terminal_host")}
            >
              {sshHosts.map((host) => (
                <option key={host.id} value={host.id}>
                  {host.label}
                </option>
              ))}
            </select>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => handleSpawnSsh(effectiveHostId)}
              disabled={spawnTerminal.isPending}
            >
              <Plus size={13} aria-hidden="true" />
              {t("terminals.new_ssh")}
            </Button>
          </div>
        ) : hosts && hosts.length > 0 ? (
          <p className={styles.spawnHint}>
            {t("capabilities.terminal_no_eligible")}
          </p>
        ) : null}
      </header>

      {spawnError && (
        <div className={styles.spawnError} role="alert">
          {spawnError}
        </div>
      )}

      <div className={styles.tabsContainer}>
        {openTabs.map((tab) => (
          <button
            key={tab.id}
            className={styles.tab}
            data-active={tab.id === activeTabId ? "true" : "false"}
            onClick={() => handleTabClick(tab.id)}
            aria-label={tab.label}
          >
            {tab.type === "ssh" ? (
              <span
                style={{
                  fontSize: "12px",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                🖥️
              </span>
            ) : (
              <TerminalIcon size={12} aria-hidden="true" />
            )}
            <span>{tab.label}</span>
            <button
              className={styles.tabClose}
              onClick={(event) => {
                event.stopPropagation();
                void handleCloseTab(tab.id);
              }}
              aria-label={t("terminals.close")}
            >
              ×
            </button>
          </button>
        ))}
      </div>

      <div className={styles.terminalArea}>
        {openTabs.length === 0 ? (
          <div className={styles.emptyState}>
            <span className={styles.emptyStateIcon}>
              <TerminalIcon size={48} aria-hidden="true" />
            </span>
            <h2 className={styles.emptyStateTitle}>
              {t("terminals.no_sessions")}
            </h2>
            <p className={styles.emptyStateHint}>
              {t("terminals.open_terminal_hint")}
            </p>
          </div>
        ) : activeTerminal ? (
          <Terminal sessionId={activeTerminal.id} />
        ) : null}
      </div>
    </div>
  );
}
