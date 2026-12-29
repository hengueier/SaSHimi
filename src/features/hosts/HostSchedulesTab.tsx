import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CalendarClock, FileText, Play, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Badge } from "@/ui/Badge/Badge";
import { Button } from "@/ui/Button/Button";
import { Dialog } from "@/ui/Dialog/Dialog";
import { EmptyState } from "@/ui/EmptyState/EmptyState";
import { Field } from "@/ui/Field/Field";
import { Input, Textarea } from "@/ui/Input/Input";
import { errorMessage } from "@/lib/ipc";
import type { RemoteJob } from "@/lib/types";
import {
  useCancelRemoteJob,
  useCreateRemoteJob,
  useRemoteJobLogs,
  useRemoteJobs,
  useRunRemoteJobNow,
} from "./api";
import styles from "./HostSchedulesTab.module.scss";

const PRESETS = [5, 15, 60];

function jobDisplayName(job: RemoteJob): string {
  return job.name || job.id.slice(0, 8);
}

export function HostSchedulesTab({ hostId }: { hostId: string }) {
  const { t } = useTranslation();
  const jobs = useRemoteJobs(hostId);
  const createJob = useCreateRemoteJob(hostId);
  const cancelJob = useCancelRemoteJob(hostId);
  const runNow = useRunRemoteJobNow(hostId);

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [command, setCommand] = useState("");
  const [runAt, setRunAt] = useState(() => localInput(new Date(Date.now() + 10 * 60_000)));
  const [formError, setFormError] = useState<string | null>(null);

  const [cancelling, setCancelling] = useState<RemoteJob | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [logsJob, setLogsJob] = useState<RemoteJob | null>(null);
  const logs = useRemoteJobLogs(hostId, logsJob?.id ?? null);
  const [actionError, setActionError] = useState<string | null>(null);

  function openCreate() {
    setFormError(null);
    setName("");
    setCommand("");
    setRunAt(localInput(new Date(Date.now() + 10 * 60_000)));
    setCreateOpen(true);
  }

  async function submitCreate() {
    setFormError(null);
    const epoch = Math.floor(new Date(runAt).getTime() / 1000);
    if (!Number.isFinite(epoch)) {
      setFormError(t("schedules.invalid_date"));
      return;
    }
    try {
      await createJob.mutateAsync({ name: name.trim() || "job", command, runAt: epoch });
      setCreateOpen(false);
    } catch (err) {
      setFormError(errorMessage(err));
    }
  }

  async function confirmCancel() {
    if (!cancelling) return;
    setCancelError(null);
    try {
      await cancelJob.mutateAsync(cancelling.id);
      setCancelling(null);
    } catch (err) {
      setCancelError(errorMessage(err));
    }
  }

  return (
    <div className={styles.wrapper}>
      <div className={styles.toolbar}>
        <p className={styles.hint}>{t("schedules.hint")}</p>
        <Button variant="primary" size="sm" onClick={openCreate}>
          <Plus size={14} aria-hidden="true" />
          {t("schedules.schedule_command")}
        </Button>
      </div>

      {actionError && <p className={styles.errorText}>{actionError}</p>}

      {jobs.isLoading && <p className={styles.muted}>{t("schedules.loading")}</p>}

      {jobs.isError && (
        <div className={styles.errorBox}>
          <span>{t("common.error_list", { error: errorMessage(jobs.error) })}</span>
          <Button size="sm" onClick={() => void jobs.refetch()}>
            <RefreshCw size={13} aria-hidden="true" />
            {t("common.retry")}
          </Button>
        </div>
      )}

      {jobs.data && jobs.data.length === 0 && (
        <EmptyState
          icon={CalendarClock}
          title={t("schedules.empty_title")}
          description={t("schedules.empty_description")}
          action={
            <Button variant="primary" onClick={openCreate}>
              <Plus size={14} aria-hidden="true" />
              {t("schedules.schedule_command")}
            </Button>
          }
        />
      )}

      {jobs.data && jobs.data.length > 0 && (
        <table className={styles.table}>
          <thead>
            <tr>
              <th>{t("schedules.col_name")}</th>
              <th>{t("schedules.col_scheduled")}</th>
              <th>{t("schedules.col_command")}</th>
              <th>{t("schedules.col_status")}</th>
              <th aria-label={t("common.actions")} />
            </tr>
          </thead>
          <tbody>
            {jobs.data.map((job) => (
              <tr key={job.id}>
                <td>{jobDisplayName(job)}</td>
                <td className={styles.mono}>{job.next_run ?? (job.calendar || "—")}</td>
                <td>
                  <span className={styles.command} title={job.command}>
                    {job.command || "—"}
                  </span>
                </td>
                <td>
                  <Badge tone={job.active ? "accent" : "neutral"}>
                    {job.active ? t("schedules.active") : t("schedules.inactive")}
                  </Badge>
                </td>
                <td>
                  <div className={styles.actions}>
                    <Button
                      size="sm"
                      variant="ghost"
                      title={t("schedules.view_logs")}
                      aria-label={t("schedules.view_logs_label", { name: jobDisplayName(job) })}
                      onClick={() => setLogsJob(job)}
                    >
                      <FileText size={13} aria-hidden="true" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      title={t("schedules.run_now")}
                      aria-label={t("schedules.run_now_label", { name: jobDisplayName(job) })}
                      disabled={runNow.isPending}
                      onClick={() =>
                        runNow.mutate(job.id, {
                          onError: (err) => setActionError(errorMessage(err)),
                        })
                      }
                    >
                      <Play size={13} aria-hidden="true" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      title={t("schedules.cancel_title")}
                      aria-label={t("schedules.cancel_label", { name: jobDisplayName(job) })}
                      onClick={() => {
                        setCancelError(null);
                        setCancelling(job);
                      }}
                    >
                      <Trash2 size={13} aria-hidden="true" />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <Dialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title={t("schedules.schedule_command")}
        description={t("schedules.create_description")}
        footer={
          <>
            <Button onClick={() => setCreateOpen(false)} disabled={createJob.isPending}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="primary"
              onClick={() => void submitCreate()}
              loading={createJob.isPending}
              disabled={!command.trim()}
            >
              {t("schedules.schedule_submit")}
            </Button>
          </>
        }
      >
        <div className={styles.form}>
          <Field label={t("schedules.name")} htmlFor="job-name">
            <Input
              id="job-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t("schedules.name_placeholder")}
            />
          </Field>

          <Field
            label={t("schedules.command")}
            htmlFor="job-command"
            hint={t("schedules.command_hint")}
          >
            <Textarea
              id="job-command"
              rows={4}
              value={command}
              onChange={(event) => setCommand(event.target.value)}
              placeholder="rsync -a /data /backup && echo ok"
              className={styles.mono}
              spellCheck={false}
            />
          </Field>

          <Field label={t("schedules.when")} htmlFor="job-when">
            <Input
              id="job-when"
              type="datetime-local"
              value={runAt}
              onChange={(event) => setRunAt(event.target.value)}
            />
          </Field>

          <div className={styles.presets}>
            {PRESETS.map((minutes) => (
              <button
                key={minutes}
                type="button"
                className={styles.preset}
                onClick={() => setRunAt(localInput(new Date(Date.now() + minutes * 60_000)))}
              >
                {t("schedules.in_minutes", { minutes })}
              </button>
            ))}
            <button
              type="button"
              className={styles.preset}
              onClick={() => {
                const date = new Date();
                date.setDate(date.getDate() + 1);
                date.setHours(3, 0, 0, 0);
                setRunAt(localInput(date));
              }}
            >
              {t("schedules.tomorrow")}
            </button>
          </div>

          <p className={styles.dialogText}>
            {t("schedules.privilege_before")}
            <span className={styles.mono}>sudo -n</span>
            {t("schedules.privilege_after")}
          </p>

          {formError && <p className={styles.errorText}>{formError}</p>}
        </div>
      </Dialog>

      <Dialog
        open={cancelling !== null}
        onOpenChange={(open) => {
          if (!open) setCancelling(null);
        }}
        title={t("schedules.cancel_title")}
        description={
          cancelling
            ? t("schedules.cancel_dialog_description", { name: jobDisplayName(cancelling) })
            : undefined
        }
        size="sm"
        footer={
          <>
            <Button onClick={() => setCancelling(null)} disabled={cancelJob.isPending}>
              {t("common.back")}
            </Button>
            <Button
              variant="danger"
              onClick={() => void confirmCancel()}
              loading={cancelJob.isPending}
            >
              {t("schedules.cancel_title")}
            </Button>
          </>
        }
      >
        <p className={styles.dialogText}>{t("schedules.cancel_dialog_body")}</p>
        {cancelError && <p className={styles.errorText}>{cancelError}</p>}
      </Dialog>

      <Dialog
        open={logsJob !== null}
        onOpenChange={(open) => {
          if (!open) setLogsJob(null);
        }}
        title={t("schedules.logs_title", {
          name: logsJob ? jobDisplayName(logsJob) : "",
        })}
        size="md"
        footer={<Button onClick={() => setLogsJob(null)}>{t("common.close")}</Button>}
      >
        {logs.isLoading && <p className={styles.muted}>{t("schedules.loading_logs")}</p>}
        {logs.isError && <p className={styles.errorText}>{errorMessage(logs.error)}</p>}
        {logs.data !== undefined && (
          <pre className={styles.logs}>{logs.data.trim() || t("schedules.no_logs")}</pre>
        )}
      </Dialog>
    </div>
  );
}

function localInput(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}
