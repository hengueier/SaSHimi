import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Download, KeyRound, Pencil, Plus, RefreshCw, Server, Trash2, Upload } from "lucide-react";
import { Badge } from "@/ui/Badge/Badge";
import { Button } from "@/ui/Button/Button";
import { Dialog } from "@/ui/Dialog/Dialog";
import { EmptyState } from "@/ui/EmptyState/EmptyState";
import { formatDateTime } from "@/i18n/locales";
import { errorMessage } from "@/lib/ipc";
import type { Host } from "@/lib/types";
import { useDeleteHost, useDeleteHosts, useHosts } from "./api";
import { ExportSshConfigDialog } from "./ExportSshConfigDialog";
import { HostDetailPage } from "./HostDetailPage";
import { HostFormDialog } from "./HostFormDialog";
import { ImportSshConfigDialog } from "./ImportSshConfigDialog";
import { StatusPanel } from "./StatusPanel";
import styles from "./HostsPage.module.scss";

export function HostsPage() {
  const { t, i18n } = useTranslation();
  const hosts = useHosts();
  const deleteHost = useDeleteHost();
  const deleteHosts = useDeleteHosts();
  const [formOpen, setFormOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [editing, setEditing] = useState<Host | null>(null);
  const [deleting, setDeleting] = useState<Host | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedHostId, setSelectedHostId] = useState<string | null>(null);
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchError, setBatchError] = useState<string | null>(null);
  const locale = i18n.resolvedLanguage ?? i18n.language;

  const data = useMemo(() => hosts.data ?? [], [hosts.data]);

  useEffect(() => {
    setSelected((current) => {
      const valid = new Set(data.map((host) => host.id));
      const next = new Set([...current].filter((id) => valid.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [data]);

  function openCreate() {
    setEditing(null);
    setFormOpen(true);
  }

  function openEdit(host: Host) {
    setEditing(host);
    setFormOpen(true);
  }

  function openDelete(host: Host) {
    setDeleteError(null);
    setDeleting(host);
  }

  async function confirmDelete() {
    if (!deleting) return;
    try {
      await deleteHost.mutateAsync(deleting.id);
      setDeleting(null);
    } catch (error) {
      setDeleteError(errorMessage(error));
    }
  }

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  const count = data.length;
  const allSelected = count > 0 && selected.size === count;
  const someSelected = selected.size > 0 && !allSelected;

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(data.map((host) => host.id)));
  }

  function toggleSelectionMode() {
    setSelectionMode((current) => !current);
    setSelected(new Set());
  }

  async function confirmBatchDelete() {
    try {
      await deleteHosts.mutateAsync([...selected]);
      setSelected(new Set());
      setBatchOpen(false);
      setSelectionMode(false);
    } catch (error) {
      setBatchError(errorMessage(error));
    }
  }

  const selectedHost = selectedHostId
    ? data.find((host) => host.id === selectedHostId)
    : undefined;

  if (selectedHost) {
    return <HostDetailPage host={selectedHost} onBack={() => setSelectedHostId(null)} />;
  }

  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>{t("hosts.title")}</h1>
          <p className={styles.subtitle}>
            {hosts.data
              ? t("hosts.subtitle_registered", { count })
              : t("hosts.subtitle_inventory")}
          </p>
        </div>
        <div className={styles.headerActions}>
          <Button onClick={() => setImportOpen(true)}>
            <Download size={14} aria-hidden="true" />
            {t("common.import")}
          </Button>
          <Button onClick={() => setExportOpen(true)}>
            <Upload size={14} aria-hidden="true" />
            {t("common.export")}
          </Button>
          <Button onClick={toggleSelectionMode} disabled={count === 0}>
            {selectionMode ? t("hosts.exit_selection") : t("hosts.select")}
          </Button>
          <Button variant="primary" onClick={openCreate}>
            <Plus size={14} aria-hidden="true" />
            {t("hosts.new")}
          </Button>
        </div>
      </header>

      {hosts.isError && (
        <div className={styles.error}>
          <span>{t("hosts.load_error", { error: errorMessage(hosts.error) })}</span>
          <Button size="sm" onClick={() => void hosts.refetch()}>
            <RefreshCw size={13} aria-hidden="true" />
            {t("common.retry")}
          </Button>
        </div>
      )}

      <div className={styles.content}>
        <div className={styles.mainColumn}>
          {hosts.isLoading && <p className={styles.loading}>{t("hosts.loading")}</p>}

          {hosts.data && count === 0 && (
            <EmptyState
              icon={Server}
              title={t("hosts.empty_title")}
              description={t("hosts.empty_description")}
              action={
                <Button variant="primary" onClick={openCreate}>
                  <Plus size={14} aria-hidden="true" />
                  {t("hosts.add")}
                </Button>
              }
            />
          )}

          {selectionMode && count > 0 && (
            <div className={styles.selectionBar}>
              <label className={styles.selectAll}>
                <input
                  type="checkbox"
                  className={styles.checkbox}
                  checked={allSelected}
                  ref={(element) => {
                    if (element) {
                      element.indeterminate = someSelected;
                    }
                  }}
                  onChange={toggleAll}
                />
                {t("hosts.select_all")}
              </label>
              <span className={styles.selectionCount}>
                {t("hosts.selected_count", { count: selected.size })}
              </span>
              <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
                {t("hosts.clear_selection")}
              </Button>
              <Button
                size="sm"
                variant="danger"
                disabled={selected.size === 0}
                onClick={() => {
                  setBatchError(null);
                  setBatchOpen(true);
                }}
              >
                <Trash2 size={13} aria-hidden="true" />
                {t("common.delete")}
              </Button>
            </div>
          )}

          {hosts.data && count > 0 && (
            <div className={styles.hostList}>
              {hosts.data.map((host) => (
                <article
                  key={host.id}
                  className={`${styles.hostCard} ${
                    selectionMode && selected.has(host.id) ? styles.hostCardSelected : ""
                  }`}
                >
                  <div className={styles.hostTop}>
                    {selectionMode && (
                      <input
                        type="checkbox"
                        className={styles.checkbox}
                        checked={selected.has(host.id)}
                        onChange={() => toggle(host.id)}
                        aria-label={t("hosts.select_host", { label: host.label })}
                      />
                    )}

                    <button
                      type="button"
                      className={styles.hostLink}
                      onClick={() => setSelectedHostId(host.id)}
                    >
                      <span className={styles.hostName}>{host.label}</span>
                      <span className={styles.hostAddress}>
                        {host.hostname}
                        {host.port !== 22 ? `:${host.port}` : ""}
                      </span>
                    </button>

                    <div className={styles.actions}>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={t("hosts.edit_host", { label: host.label })}
                        onClick={() => openEdit(host)}
                      >
                        <Pencil size={14} aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={t("hosts.remove_host", { label: host.label })}
                        onClick={() => openDelete(host)}
                      >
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

                  <span className={styles.lastSeen}>
                    {host.last_seen_at
                      ? formatDateTime(host.last_seen_at, locale)
                      : t("hosts.never_connected")}
                  </span>
                </article>
              ))}
            </div>
          )}
        </div>
        <StatusPanel
          hosts={hosts.data ?? []}
          onConfigure={(hostId) => setSelectedHostId(hostId)}
        />
      </div>

      <HostFormDialog open={formOpen} onOpenChange={setFormOpen} host={editing} />

      <ImportSshConfigDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        existingHosts={hosts.data ?? []}
      />

      <ExportSshConfigDialog open={exportOpen} onOpenChange={setExportOpen} />

      <Dialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title={t("hosts.delete_title")}
        description={t("hosts.delete_description")}
        size="sm"
        footer={
          <>
            <Button onClick={() => setDeleting(null)} disabled={deleteHost.isPending}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="danger"
              onClick={() => void confirmDelete()}
              loading={deleteHost.isPending}
            >
              {t("common.remove")}
            </Button>
          </>
        }
      >
        <p className={styles.confirmText}>
          {t("hosts.delete_confirm", { label: deleting?.label ?? "" })}
        </p>
        {deleteError && <p className={styles.dialogError}>{deleteError}</p>}
      </Dialog>

      <Dialog
        open={batchOpen}
        onOpenChange={setBatchOpen}
        title={t("hosts.batch_delete_title")}
        description={t("hosts.batch_delete_description", { count: selected.size })}
        size="sm"
        footer={
          <>
            <Button onClick={() => setBatchOpen(false)} disabled={deleteHosts.isPending}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="danger"
              onClick={() => void confirmBatchDelete()}
              loading={deleteHosts.isPending}
            >
              {t("hosts.delete_button_count", { count: selected.size })}
            </Button>
          </>
        }
      >
        <p className={styles.confirmText}>{t("hosts.batch_delete_confirm")}</p>
        {batchError && <p className={styles.dialogError}>{batchError}</p>}
      </Dialog>
    </section>
  );
}
