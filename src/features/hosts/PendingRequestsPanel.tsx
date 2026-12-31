import { useState } from "react";
import { useTranslation } from "react-i18next";
import { RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "@/ui/Button/Button";
import { errorMessage } from "@/lib/ipc";
import type { PermissionId, RequestsReport } from "@/lib/types";
import {
  useCheckPermissionRequests,
  usePermissionRequests,
  useRespondPermissionRequest,
} from "./api";
import styles from "./PendingRequestsPanel.module.scss";

export function PendingRequestsPanel({
  hostId,
  hostLabel,
}: {
  hostId: string;
  hostLabel: string;
}) {
  const { t } = useTranslation();
  const requests = usePermissionRequests(hostId);
  const check = useCheckPermissionRequests(hostId);
  const respond = useRespondPermissionRequest(hostId);
  const [report, setReport] = useState<RequestsReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function runCheck() {
    setError(null);
    try {
      setReport(await check.mutateAsync());
      await requests.refetch();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function reply(
    username: string,
    permission: string,
    approved: boolean,
  ) {
    setError(null);
    try {
      await respond.mutateAsync({ username, permission, approved });
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const pending = requests.data ?? [];

  return (
    <div className={styles.wrapper}>
      <div className={styles.toolbar}>
        <span className={styles.title}>
          <ShieldCheck size={14} aria-hidden="true" />
          {t("requests.title")}
          {pending.length > 0 && ` · ${t("requests.pending_count", { count: pending.length })}`}
        </span>
        <Button size="sm" onClick={() => void runCheck()} loading={check.isPending}>
          <RefreshCw size={13} aria-hidden="true" />
          {t("requests.check")}
        </Button>
      </div>

      {error && <p className={styles.error}>{error}</p>}
      {report?.tampered.map((user) => (
        <p key={`t-${user}`} className={styles.alert}>
          {t("requests.tamper_alert", { user })}
        </p>
      ))}
      {report?.auto_granted.map((user) => (
        <p key={`a-${user}`} className={styles.info}>
          {t("requests.trust_auto", { user })}
        </p>
      ))}

      {pending.length === 0 ? (
        <p className={styles.muted}>{t("requests.empty")}</p>
      ) : (
        <ul className={styles.list}>
          {pending.map((request) => (
            <li key={request.username} className={styles.item}>
              <div className={styles.details}>
                <span className={styles.user}>
                  {t("requests.from", { user: request.username, host: hostLabel })}
                </span>
                <span className={styles.permission}>
                  {t(`permissions.${request.permission as PermissionId}`)} · {request.duration_minutes} min
                </span>
                {request.message && <span className={styles.message}>{request.message}</span>}
              </div>
              <div className={styles.actions}>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => void reply(request.username, request.permission, true)}
                  loading={respond.isPending}
                >
                  {t("requests.grant")}
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => void reply(request.username, request.permission, false)}
                  disabled={respond.isPending}
                >
                  {t("requests.deny")}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
