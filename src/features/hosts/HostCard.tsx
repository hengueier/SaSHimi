import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { KeyRound, Pencil, Trash2 } from "lucide-react";
import { Badge } from "@/ui/Badge/Badge";
import { Button } from "@/ui/Button/Button";
import { formatDateTime } from "@/i18n/locales";
import { ipc } from "@/lib/ipc";
import type { Host } from "@/lib/types";
import { DiskUsageBar } from "./components/DiskUsageBar";
import styles from "./HostsPage.module.scss";

interface HostCardProps {
  host: Host;
  locale: string;
  onEdit: (host: Host) => void;
  onDelete: (host: Host) => void;
  onSelect: (id: string) => void;
  onOpen: (id: string) => void;
  selected: ReadonlySet<string>;
  selectionMode: boolean;
}

export function HostCard({
  host,
  locale,
  onEdit,
  onDelete,
  onSelect,
  onOpen,
  selected,
  selectionMode,
}: HostCardProps) {
  const { t } = useTranslation();

  const { data: diskUsage, isError: diskError } = useQuery({
    queryKey: ["disk-usage", host.id],
    queryFn: () =>
      ipc<{ total: number; used: number; available: number; percent: number }>(
        "get_disk_usage",
        { id: host.id },
      ),
    refetchInterval: 30 * 60 * 1000,
  });

  return (
    <article
      className={`${styles.hostCard} ${selectionMode && selected.has(host.id) ? styles.hostCardSelected : ""}`}
    >
      <div className={styles.hostTop}>
        {selectionMode && (
          <input
            type="checkbox"
            className={styles.checkbox}
            checked={selected.has(host.id)}
            onChange={() => onSelect(host.id)}
            aria-label={t("hosts.select_host", { label: host.label })}
          />
        )}

        <button type="button" className={styles.hostLink} onClick={() => onOpen(host.id)}>
          <span className={styles.hostName}>{host.label}</span>
          <span className={styles.hostAddress}>
            {host.hostname}
            {host.port !== 22 ? `:${host.port}` : ""}
          </span>
        </button>

        <div className={styles.actions}>
          <Button variant="ghost" size="sm" aria-label={t("hosts.edit_host", { label: host.label })} onClick={() => onEdit(host)}>
            <Pencil size={14} aria-hidden="true" />
          </Button>
          <Button variant="ghost" size="sm" aria-label={t("hosts.remove_host", { label: host.label })} onClick={() => onDelete(host)}>
            <Trash2 size={14} aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div className={styles.hostMeta}>
        <span className={styles.mono}>{host.username}</span>
        <Badge tone={host.auth_method === "key" ? "accent" : "neutral"}>
          {host.auth_method === "key" ? (
            <>
              <KeyRound size={10} aria-hidden="true" /> {t("hosts.auth_key")}
            </>
          ) : (
            t("hosts.auth_password")
          )}
        </Badge>
        {host.tags.map((tag) => (
          <Badge key={tag}>{tag}</Badge>
        ))}
      </div>

      <DiskUsageBar
        usage={diskUsage ?? null}
        error={diskError}
        compact
      />

      <span className={styles.lastSeen}>
        {host.last_seen_at ? formatDateTime(host.last_seen_at, locale) : t("hosts.never_connected")}
      </span>
    </article>
  );
}
