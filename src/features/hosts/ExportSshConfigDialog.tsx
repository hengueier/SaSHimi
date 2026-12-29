import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/ui/Button/Button";
import { Dialog } from "@/ui/Dialog/Dialog";
import { Field } from "@/ui/Field/Field";
import { Input } from "@/ui/Input/Input";
import { errorMessage, ipc } from "@/lib/ipc";
import { useExportSshConfig } from "./api";
import styles from "./SshConfigDialogs.module.scss";

interface ExportSshConfigDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ExportSshConfigDialog({ open, onOpenChange }: ExportSshConfigDialogProps) {
  const { t } = useTranslation();
  const exported = useExportSshConfig(open);
  const [path, setPath] = useState("~/.ssh/config.sashimi");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setFeedback(null);
      setError(null);
    }
  }, [open]);

  const content = exported.data ?? "";
  const ready = exported.data !== undefined;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(content);
      setFeedback(t("export.copied"));
      setError(null);
    } catch {
      setError(t("export.copy_error"));
    }
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const savedPath = await ipc<string>("save_ssh_config_export", { content, path });
      setFeedback(t("export.saved", { path: savedPath }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("export.title")}
      description={t("export.description")}
      footer={
        <>
          <Button onClick={() => onOpenChange(false)}>{t("common.close")}</Button>
          <Button onClick={() => void handleCopy()} disabled={!ready}>
            {t("export.copy")}
          </Button>
          <Button
            variant="primary"
            onClick={() => void handleSave()}
            loading={saving}
            disabled={!ready}
          >
            {t("export.save_file")}
          </Button>
        </>
      }
    >
      {exported.isLoading && <p className={styles.muted}>{t("export.loading")}</p>}

      {exported.isError && (
        <p className={styles.errorText}>
          {t("export.error", { error: errorMessage(exported.error) })}
        </p>
      )}

      {ready && (
        <>
          <textarea
            className={styles.output}
            readOnly
            rows={12}
            value={content}
            spellCheck={false}
            onFocus={(event) => event.currentTarget.select()}
          />

          <Field
            label={t("export.save_in")}
            htmlFor="export-path"
            hint={t("export.save_hint")}
          >
            <Input
              id="export-path"
              value={path}
              onChange={(event) => setPath(event.target.value)}
              className={styles.mono}
            />
          </Field>
        </>
      )}

      {feedback && <p className={styles.feedback}>{feedback}</p>}
      {error && <p className={styles.errorText}>{error}</p>}
    </Dialog>
  );
}
