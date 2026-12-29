import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { KeyRound } from "lucide-react";
import { Badge } from "@/ui/Badge/Badge";
import { Button } from "@/ui/Button/Button";
import { Dialog } from "@/ui/Dialog/Dialog";
import { Field } from "@/ui/Field/Field";
import { Input } from "@/ui/Input/Input";
import { errorMessage } from "@/lib/ipc";
import type { Host, HostInput, SshConfigEntry } from "@/lib/types";
import { useImportHosts, useSshConfigPreview } from "./api";
import styles from "./SshConfigDialogs.module.scss";

interface ImportSshConfigDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingHosts: Host[];
}

function isDuplicate(entry: SshConfigEntry, existingHosts: Host[]): boolean {
  const hostname = entry.hostname ?? entry.alias;
  return existingHosts.some(
    (host) => host.hostname === hostname && (entry.user === null || host.username === entry.user),
  );
}

export function ImportSshConfigDialog({
  open,
  onOpenChange,
  existingHosts,
}: ImportSshConfigDialogProps) {
  const { t } = useTranslation();
  const preview = useSshConfigPreview(open);
  const importHosts = useImportHosts();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [defaultUser, setDefaultUser] = useState("");
  const [error, setError] = useState<string | null>(null);

  const entries = useMemo(() => preview.data?.entries ?? [], [preview.data]);
  const selectedEntries = useMemo(
    () => entries.filter((entry) => selected.has(entry.alias)),
    [entries, selected],
  );
  const needsDefaultUser = selectedEntries.some((entry) => !entry.user);
  const missingUser = needsDefaultUser && !defaultUser.trim();
  const initialized = useRef(false);

  useEffect(() => {
    if (open) {
      setError(null);
      setDefaultUser("");
    }
  }, [open]);

  useEffect(() => {
    if (!open) {
      initialized.current = false;
      return;
    }
    if (preview.data && !initialized.current) {
      initialized.current = true;
      setSelected(
        new Set(
          preview.data.entries
            .filter((entry) => !isDuplicate(entry, existingHosts))
            .map((entry) => entry.alias),
        ),
      );
    }
  }, [open, preview.data, existingHosts]);

  function toggle(alias: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(alias)) {
        next.delete(alias);
      } else {
        next.add(alias);
      }
      return next;
    });
  }

  async function handleImport() {
    const data = preview.data;
    if (!data || selectedEntries.length === 0 || missingUser) return;

    const inputs: HostInput[] = selectedEntries.map((entry) => ({
      label: entry.alias,
      hostname: entry.hostname ?? entry.alias,
      port: entry.port ?? 22,
      username: entry.user ?? defaultUser.trim(),
      auth_method: "key",
      key_id: null,
      identity_files: entry.identity_files,
      tags: [t("import.tag")],
      notes: [
        t("import.note", { path: data.path }),
        entry.identity_files.length > 0
          ? `IdentityFile: ${entry.identity_files.join(", ")}`
          : null,
      ]
        .filter(Boolean)
        .join("\n"),
    }));

    try {
      await importHosts.mutateAsync(inputs);
      onOpenChange(false);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("import.title")}
      description={t("import.description")}
      footer={
        <>
          <Button onClick={() => onOpenChange(false)} disabled={importHosts.isPending}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="primary"
            onClick={() => void handleImport()}
            loading={importHosts.isPending}
            disabled={selectedEntries.length === 0 || missingUser}
          >
            {selectedEntries.length > 0
              ? t("import.confirm_count", { count: selectedEntries.length })
              : t("import.confirm")}
          </Button>
        </>
      }
    >
      {preview.isLoading && <p className={styles.muted}>{t("import.loading")}</p>}

      {preview.isError && (
        <p className={styles.errorText}>
          {t("import.error", { error: errorMessage(preview.error) })}
        </p>
      )}

      {preview.data && entries.length === 0 && (
        <p className={styles.muted}>{t("import.empty", { path: preview.data.path })}</p>
      )}

      {preview.data && entries.length > 0 && (
        <>
          <div className={styles.list}>
            {entries.map((entry) => {
              const duplicate = isDuplicate(entry, existingHosts);
              return (
                <label
                  key={entry.alias}
                  className={`${styles.entry} ${duplicate ? styles.entryDisabled : ""}`}
                >
                  <input
                    type="checkbox"
                    className={styles.checkbox}
                    checked={selected.has(entry.alias)}
                    disabled={duplicate}
                    onChange={() => toggle(entry.alias)}
                  />
                  <span className={styles.entryMain}>
                    <span className={styles.alias}>{entry.alias}</span>
                    <span className={styles.detail}>
                      {entry.user ?? t("import.user_default")}@{entry.hostname ?? entry.alias}
                      {entry.port && entry.port !== 22 ? `:${entry.port}` : ""}
                    </span>
                  </span>
                  {entry.identity_files.length > 0 && (
                    <span className={styles.identity} title={entry.identity_files.join(", ")}>
                      <KeyRound size={12} aria-hidden="true" />
                    </span>
                  )}
                  {duplicate && <Badge>{t("import.duplicate")}</Badge>}
                </label>
              );
            })}
          </div>

          <p className={styles.hint}>{t("import.resolved_hint")}</p>

          {needsDefaultUser && (
            <Field
              label={t("import.default_user_label")}
              htmlFor="import-default-user"
              hint={t("import.default_user_hint")}
            >
              <Input
                id="import-default-user"
                value={defaultUser}
                onChange={(event) => setDefaultUser(event.target.value)}
                placeholder={t("import.default_user_placeholder")}
                className={styles.mono}
              />
            </Field>
          )}
        </>
      )}

      {error && <p className={styles.errorText}>{error}</p>}
    </Dialog>
  );
}
