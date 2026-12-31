import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Container, FileText, Play, RefreshCw, RotateCcw, Square, Trash2 } from "lucide-react";
import { Badge } from "@/ui/Badge/Badge";
import { Button } from "@/ui/Button/Button";
import { Dialog } from "@/ui/Dialog/Dialog";
import { EmptyState } from "@/ui/EmptyState/EmptyState";
import { errorMessage } from "@/lib/ipc";
import type { DockerAction, DockerContainer } from "@/lib/types";
import { useDockerAction, useDockerContainers, useDockerLogs } from "./api";
import styles from "./HostDockerTab.module.scss";

const TAIL_OPTIONS = [100, 200, 500];

function stateTone(state: string): "accent" | "danger" | "warning" | "neutral" {
  if (state === "running") return "accent";
  if (state === "exited" || state === "dead") return "danger";
  if (state === "paused" || state === "restarting" || state === "created") return "warning";
  return "neutral";
}

function healthTone(health: string | null): "accent" | "danger" | "warning" | "neutral" {
  if (health === "healthy") return "accent";
  if (health === "unhealthy") return "danger";
  if (health === "starting") return "warning";
  return "neutral";
}

export function HostDockerTab({ hostId }: { hostId: string }) {
  const { t } = useTranslation();
  const containers = useDockerContainers(hostId);
  const action = useDockerAction(hostId);

  const [pending, setPending] = useState<{ container: DockerContainer; action: DockerAction } | null>(null);
  const [forceRemove, setForceRemove] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [logsTarget, setLogsTarget] = useState<string | null>(null);
  const [tail, setTail] = useState(200);
  const logs = useDockerLogs(hostId, logsTarget, tail);

  function actionLabel(value: DockerAction): string {
    if (value === "start") return t("docker.action_start");
    if (value === "stop") return t("docker.action_stop");
    if (value === "restart") return t("docker.action_restart");
    return t("docker.action_remove");
  }

  function openAction(container: DockerContainer, value: DockerAction) {
    setActionError(null);
    setForceRemove(false);
    setPending({ container, action: value });
  }

  async function confirmAction() {
    if (!pending) return;
    setActionError(null);
    try {
      await action.mutateAsync({
        container: pending.container.name,
        action: pending.action,
        force: pending.action === "remove" ? forceRemove : false,
      });
      setPending(null);
    } catch (err) {
      setActionError(errorMessage(err));
    }
  }

  return (
    <div className={styles.wrapper}>
      <div className={styles.toolbar}>
        <p className={styles.hint}>{t("docker.hint")}</p>
        <Button size="sm" onClick={() => void containers.refetch()} loading={containers.isFetching}>
          <RefreshCw size={13} aria-hidden="true" />
          {t("common.refresh")}
        </Button>
      </div>

      {containers.isLoading && <p className={styles.muted}>{t("docker.loading")}</p>}

      {containers.isError && (
        <div className={styles.errorBox}>
          <span>{t("docker.error", { error: errorMessage(containers.error) })}</span>
          <Button size="sm" onClick={() => void containers.refetch()}>
            <RefreshCw size={13} aria-hidden="true" />
            {t("common.retry")}
          </Button>
        </div>
      )}

      {containers.data && containers.data.length === 0 && (
        <EmptyState
          icon={Container}
          title={t("docker.empty_title")}
          description={t("docker.empty_description")}
        />
      )}

      {containers.data && containers.data.length > 0 && (
        <table className={styles.table}>
          <thead>
            <tr>
              <th>{t("docker.col_name")}</th>
              <th>{t("docker.col_image")}</th>
              <th>{t("docker.col_state")}</th>
              <th>{t("docker.col_health")}</th>
              <th>{t("docker.col_ports")}</th>
              <th>{t("common.actions")}</th>
            </tr>
          </thead>
          <tbody>
            {containers.data.map((container) => (
              <tr key={container.id}>
                <td>
                  <span className={styles.name}>{container.name}</span>
                  <span className={styles.mono}>{container.id}</span>
                </td>
                <td className={styles.mono}>{container.image}</td>
                <td>
                  <Badge tone={stateTone(container.state)}>{container.status || container.state}</Badge>
                </td>
                <td>
                  <Badge tone={healthTone(container.health)}>
                    {container.health ?? t("docker.health_none")}
                  </Badge>
                </td>
                <td className={styles.ports}>
                  {container.ports.length > 0 ? container.ports.join(", ") : "—"}
                </td>
                <td>
                  <div className={styles.actions}>
                    {container.state !== "running" && (
                      <Button
                        size="sm"
                        onClick={() => openAction(container, "start")}
                        title={actionLabel("start")}
                      >
                        <Play size={12} aria-hidden="true" />
                        {actionLabel("start")}
                      </Button>
                    )}
                    {container.state === "running" && (
                      <Button
                        size="sm"
                        onClick={() => openAction(container, "stop")}
                        title={actionLabel("stop")}
                      >
                        <Square size={12} aria-hidden="true" />
                        {actionLabel("stop")}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      onClick={() => openAction(container, "restart")}
                      title={actionLabel("restart")}
                    >
                      <RotateCcw size={12} aria-hidden="true" />
                      {actionLabel("restart")}
                    </Button>
                    <Button size="sm" onClick={() => setLogsTarget(container.name)}>
                      <FileText size={12} aria-hidden="true" />
                      {t("docker.action_logs")}
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => openAction(container, "remove")}
                      title={actionLabel("remove")}
                    >
                      <Trash2 size={12} aria-hidden="true" />
                      {actionLabel("remove")}
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <Dialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        size="sm"
        title={t("docker.confirm_title")}
        description={
          pending
            ? t("docker.confirm_description", {
                action: actionLabel(pending.action),
                name: pending.container.name,
              })
            : undefined
        }
        footer={
          <>
            <Button onClick={() => setPending(null)} disabled={action.isPending}>
              {t("common.cancel")}
            </Button>
            <Button
              variant={pending?.action === "remove" ? "danger" : "primary"}
              onClick={() => void confirmAction()}
              loading={action.isPending}
            >
              {t("docker.confirm_action")}
            </Button>
          </>
        }
      >
        {pending?.action === "remove" && (
          <>
            <p className={styles.dialogWarning}>{t("docker.remove_warning")}</p>
            {pending.container.state === "running" && (
              <label className={styles.forceLabel}>
                <input
                  type="checkbox"
                  checked={forceRemove}
                  onChange={(event) => setForceRemove(event.target.checked)}
                />
                {t("docker.remove_force")}
              </label>
            )}
          </>
        )}
        {actionError && <p className={styles.errorText}>{actionError}</p>}
      </Dialog>

      <Dialog
        open={logsTarget !== null}
        onOpenChange={(open) => {
          if (!open) setLogsTarget(null);
        }}
        title={logsTarget ? t("docker.logs_title", { name: logsTarget }) : ""}
        footer={
          <>
            <label className={styles.tailLabel}>
              {t("docker.logs_tail")}
              <select
                className={styles.select}
                value={tail}
                onChange={(event) => setTail(Number(event.target.value))}
              >
                {TAIL_OPTIONS.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <Button size="sm" onClick={() => void logs.refetch()} loading={logs.isFetching}>
              <RefreshCw size={13} aria-hidden="true" />
              {t("common.refresh")}
            </Button>
            <Button onClick={() => setLogsTarget(null)}>{t("common.close")}</Button>
          </>
        }
      >
        {logs.isLoading && <p className={styles.muted}>{t("docker.logs_loading")}</p>}
        {logs.isError && <p className={styles.errorText}>{errorMessage(logs.error)}</p>}
        {logs.data && logs.data.content.trim() === "" && (
          <p className={styles.muted}>{t("docker.logs_empty")}</p>
        )}
        {logs.data && logs.data.content.trim() !== "" && (
          <>
            {logs.data.truncated && <p className={styles.warning}>{t("docker.logs_truncated")}</p>}
            <pre className={styles.logs}>{logs.data.content}</pre>
          </>
        )}
      </Dialog>
    </div>
  );
}
