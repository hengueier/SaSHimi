import { useCallback, useEffect, useState } from "react";
import { Terminal as TerminalIcon, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/ui/Button/Button";
import { useHosts } from "@/features/hosts/api";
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
  const { data: terminals = [], refetch } = useTerminals();
  const spawnTerminal = useSpawnTerminal();
  const closeTerminal = useCloseTerminal();

  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [openTabs, setOpenTabs] = useState<TerminalTabState[]>([]);

  const activeTerminal = openTabs.find((tab) => tab.id === activeTabId);

  const handleSpawnLocal = useCallback(async () => {
    try {
      await spawnTerminal.mutateAsync({ type: "local" });
      await refetch();
    } catch {
      // error handled by spawnTerminal mutation
    }
  }, [spawnTerminal, refetch]);

  const handleSpawnSsh = useCallback(
    async (hostId: string) => {
      try {
        await spawnTerminal.mutateAsync({ type: "ssh", hostId });
        await refetch();
      } catch {
        // error handled
      }
    },
    [spawnTerminal, refetch],
  );

  const handleAddTab = useCallback(
    (id: string, label: string, type: "local" | "ssh") => {
      setOpenTabs((prev) => {
        if (prev.some((tab) => tab.id === id)) return prev;
        const next = [...prev, { id, label, type }];
        setActiveTabId(id);
        return next;
      });
    },
    [],
  );

  const handleCloseTab = useCallback(
    async (id: string) => {
      await closeTerminal.mutateAsync({ sessionId: id });
      setOpenTabs((prev) => {
        const next = prev.filter((tab) => tab.id !== id);
        if (activeTabId === id && next.length > 0) {
          setActiveTabId(next[0].id);
        } else if (next.length === 0) {
          setActiveTabId(null);
        }
        return next;
      });
    },
    [activeTabId, closeTerminal],
  );

  const handleTabClick = useCallback((id: string) => {
    setActiveTabId(id);
  }, []);

  // Initialize tabs from existing backend sessions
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
        {hosts && hosts.length > 0 && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => handleSpawnSsh(hosts[0].id)}
            disabled={spawnTerminal.isPending}
          >
            <Plus size={13} aria-hidden="true" />
            {t("terminals.new_ssh")}
          </Button>
        )}
      </header>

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
              <span style={{ fontSize: "12px", display: "inline-flex", alignItems: "center", gap: "4px" }}>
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
            <h2 className={styles.emptyStateTitle}>{t("terminals.no_sessions")}</h2>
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
