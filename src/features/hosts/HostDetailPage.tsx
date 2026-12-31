import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeft, KeyRound, RefreshCw } from "lucide-react";
import { Badge } from "@/ui/Badge/Badge";
import { Button } from "@/ui/Button/Button";
import { formatDateTime } from "@/i18n/locales";
import { ipc } from "@/lib/ipc";
import type { Host } from "@/lib/types";
import { useHostCapabilities, useRefreshHostCapabilities } from "./api";
import { HostSchedulesTab } from "./HostSchedulesTab";
import { HostFilesTab } from "./HostFilesTab";
import { HostUsersTab } from "./HostUsersTab";
import { HostDockerTab } from "./HostDockerTab";
import { CredentialCard } from "./CredentialCard";
import { PermissionRequestCard } from "./PermissionRequestCard";
import { PendingRequestsPanel } from "./PendingRequestsPanel";
import { DiskUsageBar } from "./components/DiskUsageBar";
import styles from "./HostDetailPage.module.scss";

type Tab = "overview" | "users" | "files" | "schedules" | "containers";

const tabs: { id: Tab; labelKey: "host_detail.tabs_overview" | "host_detail.tabs_users" | "host_detail.tabs_files" | "host_detail.tabs_schedules" | "host_detail.tabs_containers" }[] = [
  { id: "overview", labelKey: "host_detail.tabs_overview" },
  { id: "users", labelKey: "host_detail.tabs_users" },
  { id: "files", labelKey: "host_detail.tabs_files" },
  { id: "schedules", labelKey: "host_detail.tabs_schedules" },
  { id: "containers", labelKey: "host_detail.tabs_containers" },
];

interface HostDetailPageProps {
  host: Host;
  onBack: () => void;
}

export function HostDetailPage({ host, onBack }: HostDetailPageProps) {
  const { t, i18n } = useTranslation();
  const [tab, setTab] = useState<Tab>("overview");
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const caps = useHostCapabilities(host.id);
  const refreshCaps = useRefreshHostCapabilities();

  const sudoCapability = caps.data?.sudo;
  const isPermanentAdmin =
    sudoCapability === "nopasswd" || sudoCapability === "password";
  const canSudo = sudoCapability !== undefined && sudoCapability !== "none";
  const canContainers = Boolean(
    caps.data?.docker_cli && (caps.data.docker_direct || canSudo),
  );
  const visibleTabs = useMemo(
    () =>
      tabs.filter(({ id }) => {
        if (id === "overview" || id === "files") return true;
        if (id === "containers") return canContainers;
        return isPermanentAdmin;
      }),
    [isPermanentAdmin, canContainers],
  );

  useEffect(() => {
    if (!visibleTabs.some((item) => item.id === tab)) {
      setTab("overview");
    }
  }, [visibleTabs, tab]);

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
    <section className={styles.page}>
      <nav className={styles.breadcrumb} aria-label={t("host_detail.nav_label")}>
        <button type="button" className={styles.back} onClick={onBack}>
          <ChevronLeft size={14} aria-hidden="true" />
          {t("hosts.title")}
        </button>
        <span className={styles.separator}>/</span>
        <span className={styles.current}>{host.label}</span>
      </nav>

      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>{host.label}</h1>
          <p className={styles.address}>
            {host.hostname}
            {host.port !== 22 ? `:${host.port}` : ""}
          </p>
        </div>
        <div className={styles.badges}>
          <Badge>{host.username}</Badge>
          <Badge tone="accent">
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
          {caps.data && (
            <Badge tone={canSudo ? "accent" : "neutral"}>
              {sudoCapability === "temporary"
                ? t("requests.sudo_temporary")
                : sudoCapability === "nopasswd"
                  ? t("capabilities.sudo_nopasswd")
                  : sudoCapability === "password"
                    ? t("capabilities.sudo_password")
                    : t("capabilities.sudo_none")}
            </Badge>
          )}
          {canContainers && <Badge tone="accent">{t("capabilities.docker")}</Badge>}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => refreshCaps.mutate(host.id)}
            loading={refreshCaps.isPending}
            title={t("capabilities.recheck_label", { label: host.label })}
            aria-label={t("capabilities.recheck_label", { label: host.label })}
          >
            <RefreshCw size={13} aria-hidden="true" />
            {t("capabilities.recheck")}
          </Button>
        </div>
      </header>

      <div className={styles.tabs} role="tablist" aria-label={t("host_detail.tabs_label")}>
        {visibleTabs.map(({ id, labelKey }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`${styles.tab} ${tab === id ? styles.tabActive : ""}`}
            onClick={() => setTab(id)}
          >
            {t(labelKey)}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <div className={styles.panel}>
          <dl className={styles.grid}>
            <Field
              label={t("host_detail.host")}
              value={<span className={styles.mono}>{host.hostname}</span>}
            />
            <Field
              label={t("host_detail.port")}
              value={<span className={styles.mono}>{host.port}</span>}
            />
            <Field
              label={t("host_detail.username")}
              value={<span className={styles.mono}>{host.username}</span>}
            />
            <Field
              label={t("host_detail.auth")}
              value={
                host.auth_method === "key"
                  ? t("host_detail.auth_key")
                  : t("host_detail.auth_password")
              }
            />
            <Field
              label={t("host_detail.keys")}
              value={
                host.identity_files.length > 0 ? (
                  <span className={styles.mono}>{host.identity_files.join(", ")}</span>
                ) : (
                  "ssh-agent"
                )
              }
            />
            <Field
              label={t("host_detail.host_key")}
              value={
                host.host_key_fingerprint ? (
                  <span className={styles.mono}>{host.host_key_fingerprint}</span>
                ) : (
                  t("host_detail.unverified")
                )
              }
            />
            <Field
              label={t("host_detail.last_connection")}
              value={
                host.last_seen_at
                  ? formatDateTime(host.last_seen_at, locale)
                  : t("host_detail.never")
              }
            />
            <Field
              label={t("host_detail.created_at")}
              value={formatDateTime(host.created_at, locale)}
            />
            <Field
              label={t("capabilities.recheck")}
              value={
                caps.data && caps.data.checked_at > 0
                  ? t("capabilities.checked_at", {
                      date: formatDateTime(new Date(caps.data.checked_at * 1000).toISOString(), locale),
                    })
                  : t("capabilities.not_checked")
              }
            />
          </dl>

          <DiskUsageBar
            usage={diskUsage ?? null}
            error={diskError}
          />

          {isPermanentAdmin && (
            <CredentialCard
              hostId={host.id}
              title={t("host_detail.sudo_credential")}
              missingText={t("host_detail.sudo_missing")}
              dialogTitle={t("host_detail.sudo_credential")}
              dialogDescription={t("host_detail.sudo_description")}
              passwordHint={t("host_detail.password_hint")}
              hasCommand="has_sudo_password"
              setCommand="set_sudo_password"
              clearCommand="clear_sudo_password"
              onCredentialChange={() => refreshCaps.mutate(host.id)}
            />
          )}

          {sudoCapability === "none" && <PermissionRequestCard hostId={host.id} />}
          {sudoCapability === "temporary" && (
            <p className={styles.notesText}>{t("requests.temporary_no_grants")}</p>
          )}
          {isPermanentAdmin && (
            <PendingRequestsPanel hostId={host.id} hostLabel={host.label} />
          )}

          {host.auth_method === "password" && (
            <CredentialCard
              hostId={host.id}
              title={t("host_detail.ssh_credential")}
              missingText={t("host_detail.ssh_missing")}
              dialogTitle={t("host_detail.ssh_credential")}
              dialogDescription={t("host_detail.ssh_description")}
              passwordHint={t("host_detail.password_hint")}
              hasCommand="has_ssh_password"
              setCommand="set_ssh_password"
              clearCommand="clear_ssh_password"
            />
          )}

          {host.notes && (
            <div className={styles.notes}>
              <span className={styles.fieldLabel}>{t("host_detail.notes")}</span>
              <p className={styles.notesText}>{host.notes}</p>
            </div>
          )}
        </div>
      )}

      {tab === "users" && (
        <div className={styles.panel}>
          <HostUsersTab hostId={host.id} hostUsername={host.username} />
        </div>
      )}

      {tab === "files" && (
        <div className={styles.panel}>
          <HostFilesTab hostId={host.id} />
        </div>
      )}

      {tab === "schedules" && (
        <div className={styles.panel}>
          <HostSchedulesTab hostId={host.id} />
        </div>
      )}

      {tab === "containers" && (
        <div className={styles.panel}>
          <HostDockerTab hostId={host.id} />
        </div>
      )}
    </section>
  );
}

function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className={styles.field}>
      <dt className={styles.fieldLabel}>{label}</dt>
      <dd className={styles.fieldValue}>{value}</dd>
    </div>
  );
}
