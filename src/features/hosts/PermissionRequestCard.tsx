import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Send, Trash2 } from "lucide-react";
import { Button } from "@/ui/Button/Button";
import { Dialog } from "@/ui/Dialog/Dialog";
import { Field } from "@/ui/Field/Field";
import { Input, Textarea } from "@/ui/Input/Input";
import { formatDateTime } from "@/i18n/locales";
import { errorMessage } from "@/lib/ipc";
import type { PermissionId } from "@/lib/types";
import {
  useCancelPermissionRequest,
  useCreatePermissionRequest,
  useRequestStatus,
} from "./api";
import styles from "./PermissionRequestCard.module.scss";

const PERMISSIONS: PermissionId[] = [
  "sudo",
  "docker",
  "nginx",
  "adm",
  "apt",
  "backup",
  "deploy",
];

export function PermissionRequestCard({ hostId }: { hostId: string }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const status = useRequestStatus(hostId);
  const create = useCreatePermissionRequest(hostId);
  const cancel = useCancelPermissionRequest(hostId);
  const [open, setOpen] = useState(false);
  const [permission, setPermission] = useState<PermissionId>("sudo");
  const [duration, setDuration] = useState(60);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);

  function formatDate(epoch: number): string {
    return formatDateTime(new Date(epoch * 1000).toISOString(), locale);
  }

  function statusText(): string | null {
    const data = status.data;
    if (!data) return null;
    if (data.status === "granted" && data.expires_at) {
      return t("requests.granted_until", { date: formatDate(data.expires_at) });
    }
    if (data.status === "auto_granted" && data.expires_at) {
      return t("requests.auto_granted_until", { date: formatDate(data.expires_at) });
    }
    if (data.status === "denied") return t("requests.denied");
    if (data.status === "tampered") return t("requests.tampered");
    if (data.kind === "request") return t("requests.waiting");
    return null;
  }

  async function submit() {
    setError(null);
    try {
      await create.mutateAsync({ permission, durationMinutes: duration, message });
      setOpen(false);
      setMessage("");
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const text = statusText();

  return (
    <div className={styles.card}>
      <div className={styles.info}>
        <span className={styles.label}>{t("requests.title")}</span>
        <span className={styles.status}>{text ?? t("requests.empty")}</span>
      </div>
      <div className={styles.actions}>
        {status.data?.kind === "request" && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => void cancel.mutateAsync()}
            loading={cancel.isPending}
            aria-label={t("requests.cancel")}
          >
            <Trash2 size={13} aria-hidden="true" />
          </Button>
        )}
        <Button size="sm" onClick={() => { setError(null); setOpen(true); }}>
          <Send size={13} aria-hidden="true" />
          {t("requests.request_button")}
        </Button>
      </div>

      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t("requests.request_button")}
        size="sm"
        footer={
          <>
            <Button onClick={() => setOpen(false)} disabled={create.isPending}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="primary"
              onClick={() => void submit()}
              loading={create.isPending}
              disabled={duration < 1}
            >
              {t("requests.submit")}
            </Button>
          </>
        }
      >
        <div className={styles.fields}>
          <Field label={t("requests.permission")} htmlFor="request-permission">
            <select
              id="request-permission"
              className={styles.select}
              value={permission}
              onChange={(event) => setPermission(event.target.value as PermissionId)}
            >
              {PERMISSIONS.map((id) => (
                <option key={id} value={id}>
                  {t(`permissions.${id}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("requests.duration")} htmlFor="request-duration">
            <Input
              id="request-duration"
              type="number"
              min={1}
              max={43200}
              value={duration}
              onChange={(event) => setDuration(Number(event.target.value))}
              className={styles.mono}
            />
          </Field>
          <Field
            label={t("requests.message")}
            htmlFor="request-message"
            hint={t("requests.message_hint")}
          >
            <Textarea
              id="request-message"
              value={message}
              maxLength={500}
              onChange={(event) => setMessage(event.target.value)}
            />
          </Field>
        </div>
        {error && <p className={styles.error}>{error}</p>}
      </Dialog>
    </div>
  );
}
