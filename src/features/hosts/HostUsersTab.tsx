import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Clock3, RefreshCw, Users } from "lucide-react";
import { Badge } from "@/ui/Badge/Badge";
import { Button } from "@/ui/Button/Button";
import { Dialog } from "@/ui/Dialog/Dialog";
import { EmptyState } from "@/ui/EmptyState/EmptyState";
import { Field } from "@/ui/Field/Field";
import { Input } from "@/ui/Input/Input";
import { errorMessage } from "@/lib/ipc";
import type { SystemUser, TimedSudoGrant } from "@/lib/types";
import {
  useCancelTimedSudo,
  useGrantTimedSudo,
  useSetDockerGroup,
  useSetUserSudo,
  useSystemUsers,
  useTimedSudo,
} from "./api";
import styles from "./HostUsersTab.module.scss";

const PRESETS = [15, 60, 480, 1440];
const MAX_MINUTES = 43_200;

export function HostUsersTab({ hostId, hostUsername }: { hostId: string; hostUsername: string }) {
  const { t, i18n } = useTranslation();
  const users = useSystemUsers(hostId);
  const timed = useTimedSudo(hostId);
  const setSudo = useSetUserSudo(hostId);
  const setDocker = useSetDockerGroup(hostId);
  const grantTimed = useGrantTimedSudo(hostId);
  const cancelTimed = useCancelTimedSudo(hostId);
  const locale = i18n.resolvedLanguage ?? i18n.language;

  const [pending, setPending] = useState<{ user: SystemUser; enabled: boolean } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [timedUser, setTimedUser] = useState<SystemUser | null>(null);
  const [timedMinutes, setTimedMinutes] = useState(60);
  const [timedError, setTimedError] = useState<string | null>(null);
  const [dockerPending, setDockerPending] = useState<{ user: SystemUser; enabled: boolean } | null>(null);
  const [dockerError, setDockerError] = useState<string | null>(null);

  function grantFor(username: string): TimedSudoGrant | undefined {
    return timed.data?.find((grant) => grant.username === username);
  }

  function openAction(user: SystemUser, enabled: boolean) {
    setActionError(null);
    setPending({ user, enabled });
  }

  async function confirmAction() {
    if (!pending) return;
    setActionError(null);
    try {
      await setSudo.mutateAsync({ username: pending.user.name, enabled: pending.enabled });
      setPending(null);
    } catch (err) {
      setActionError(errorMessage(err));
    }
  }

  function openTimed(user: SystemUser) {
    if (user.name === hostUsername) {
      setTimedError(t("users.cannot_modify_self"));
      return;
    }
    const grant = grantFor(user.name);
    setTimedError(null);
    setTimedMinutes(grant ? Math.max(1, Math.ceil(grant.remaining_seconds / 60)) : 60);
    setTimedUser(user);
  }

  async function confirmTimedGrant() {
    if (!timedUser) return;
    if (timedUser.name === hostUsername) {
      setTimedError(t("users.cannot_modify_self"));
      return;
    }
    setTimedError(null);
    try {
      await grantTimed.mutateAsync({ username: timedUser.name, minutes: timedMinutes });
      setTimedUser(null);
    } catch (err) {
      setTimedError(errorMessage(err));
    }
  }

  async function confirmTimedCancel() {
    if (!timedUser) return;
    if (timedUser.name === hostUsername) {
      setTimedError(t("users.cannot_modify_self"));
      return;
    }
    setTimedError(null);
    try {
      await cancelTimed.mutateAsync(timedUser.name);
      setTimedUser(null);
    } catch (err) {
      setTimedError(errorMessage(err));
    }
  }

  function openDockerAction(user: SystemUser, enabled: boolean) {
    setDockerError(null);
    setDockerPending({ user, enabled });
  }

  async function confirmDockerAction() {
    if (!dockerPending) return;
    setDockerError(null);
    try {
      await setDocker.mutateAsync({
        username: dockerPending.user.name,
        enabled: dockerPending.enabled,
      });
      setDockerPending(null);
    } catch (err) {
      setDockerError(errorMessage(err));
    }
  }

  function formatRemaining(seconds: number): string {
    if (seconds <= 0) return t("users.expired");
    const minutes = Math.ceil(seconds / 60);
    if (minutes < 60) return t("users.remaining_min", { minutes });
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return rest === 0
      ? t("users.remaining_hour", { hours })
      : t("users.remaining_hour_min", { hours, minutes: String(rest).padStart(2, "0") });
  }

  function formatPreset(minutes: number): string {
    if (minutes < 60) return t("users.duration_min", { count: minutes });
    return t("users.duration_hour", { count: minutes / 60 });
  }

  function sudoBadge(user: SystemUser) {
    if (user.sudo_allowed === true) {
      return (
        <span title={user.sudo_detail ?? undefined}>
          <Badge tone="accent">
            {user.sudo_nopasswd ? t("users.sudo_nopasswd") : t("users.sudo")}
          </Badge>
        </span>
      );
    }
    if (user.sudo_allowed === false) {
      return <Badge>{t("users.no_sudo")}</Badge>;
    }
    return <Badge tone="warning">{t("users.unknown")}</Badge>;
  }

  if (users.isLoading) {
    return <p className={styles.muted}>{t("users.loading")}</p>;
  }

  if (users.isError) {
    return (
      <div className={styles.errorBox}>
        <span>{t("users.error", { error: errorMessage(users.error) })}</span>
        <Button size="sm" onClick={() => void users.refetch()}>
          <RefreshCw size={13} aria-hidden="true" />
          {t("common.retry")}
        </Button>
      </div>
    );
  }

  if (!users.data) return null;

  if (users.data.users.length === 0) {
    return (
      <EmptyState
        icon={Users}
        title={t("users.empty_title")}
        description={t("users.empty_description")}
      />
    );
  }

  const activeGrant = timedUser ? grantFor(timedUser.name) : undefined;
  const formattedMax = new Intl.NumberFormat(locale).format(MAX_MINUTES);

  return (
    <div className={styles.wrapper}>
      {users.data.sudo_status_error && (
        <div className={styles.warning}>
          <span>
            {t("users.sudo_status_warning", { error: users.data.sudo_status_error })}
          </span>
          <Button size="sm" onClick={() => void users.refetch()}>
            {t("common.retry")}
          </Button>
        </div>
      )}

      <table className={styles.table}>
        <thead>
          <tr>
            <th>{t("users.col_user")}</th>
            <th>{t("users.col_uid")}</th>
            <th>{t("users.col_groups")}</th>
            <th>{t("users.col_sudo")}</th>
            <th>{t("users.col_docker")}</th>
            <th aria-label={t("common.actions")} />
          </tr>
        </thead>
        <tbody>
          {users.data.users.map((user) => {
            const grant = grantFor(user.name);
            return (
              <tr key={user.name}>
                <td>
                  <span className={styles.userName}>{user.name}</span>
                  <span className={styles.shell}>{user.shell}</span>
                </td>
                <td className={styles.mono}>{user.uid}</td>
                <td>
                  <div className={styles.groups}>
                    {user.groups.map((group) => (
                      <Badge
                        key={group}
                        tone={group === "sudo" || group === "wheel" ? "accent" : "neutral"}
                      >
                        {group}
                      </Badge>
                    ))}
                  </div>
                </td>
                <td>
                  <div className={styles.sudoCell}>
                    {sudoBadge(user)}
                    {grant && (
                      <Badge tone="warning">
                        {t("users.temporary", {
                          remaining: formatRemaining(grant.remaining_seconds),
                        })}
                      </Badge>
                    )}
                  </div>
                </td>
                <td>
                  <div className={styles.sudoCell}>
                    <Badge tone={user.groups.includes("docker") ? "accent" : "neutral"}>
                      {user.groups.includes("docker") ? "docker" : "—"}
                    </Badge>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => openDockerAction(user, !user.groups.includes("docker"))}
                    >
                      {user.groups.includes("docker") ? t("users.revoke") : t("users.grant")}
                    </Button>
                  </div>
                </td>
                <td>
                  <div className={styles.rowActions}>
                    {user.name === hostUsername ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled
                        title={t("users.cannot_modify_self")}
                        aria-label={t("users.cannot_modify_self")}
                      >
                        <span className={styles.selfBadge}>{t("users.self")}</span>
                      </Button>
                    ) : user.sudo_allowed === true || user.in_sudo_group ? (
                      <Button size="sm" variant="ghost" onClick={() => openAction(user, false)}>
                        {t("users.revoke")}
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => openAction(user, true)}
                      >
                        {t("users.grant")}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={user.name === hostUsername}
                      title={
                        user.name === hostUsername
                          ? t("users.cannot_modify_self")
                          : t("users.grant_timed_title")
                      }
                      aria-label={
                        user.name === hostUsername
                          ? t("users.cannot_modify_self")
                          : t("users.grant_timed_label", { name: user.name })
                      }
                      onClick={() => (user.name === hostUsername ? undefined : openTimed(user))}
                    >
                      <Clock3 size={13} aria-hidden="true" />
                    </Button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <Dialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        title={pending?.enabled ? t("users.dialog_grant_title") : t("users.dialog_revoke_title")}
        description={
          pending
            ? pending.enabled
              ? t("users.dialog_grant_description", { name: pending.user.name })
              : t("users.dialog_revoke_description", { name: pending.user.name })
            : undefined
        }
        size="sm"
        footer={
          <>
            <Button onClick={() => setPending(null)} disabled={setSudo.isPending}>
              {t("common.cancel")}
            </Button>
            <Button
              variant={pending?.enabled ? "primary" : "danger"}
              onClick={() => void confirmAction()}
              loading={setSudo.isPending}
            >
              {pending?.enabled ? t("users.grant") : t("users.revoke")}
            </Button>
          </>
        }
      >
        <p className={styles.dialogText}>{t("users.dialog_change_hint")}</p>
        {pending && pending.user.name === hostUsername && (
          <p className={styles.dialogWarning}>{t("users.dialog_self_warning")}</p>
        )}
        {actionError && <p className={styles.dialogError}>{actionError}</p>}
      </Dialog>

      <Dialog
        open={timedUser !== null}
        onOpenChange={(open) => {
          if (!open) setTimedUser(null);
        }}
        title={t("users.timed_title")}
        description={
          timedUser ? t("users.timed_description", { name: timedUser.name }) : undefined
        }
        size="sm"
        footer={
          <>
            {activeGrant && (
              <Button
                variant="danger"
                disabled={timedUser?.name === hostUsername}
                onClick={() => void confirmTimedCancel()}
                loading={cancelTimed.isPending}
              >
                {t("users.revoke_now")}
              </Button>
            )}
            <Button onClick={() => setTimedUser(null)} disabled={grantTimed.isPending}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="primary"
              disabled={timedUser?.name === hostUsername}
              onClick={() => void confirmTimedGrant()}
              loading={grantTimed.isPending}
            >
              {t("users.grant")}
            </Button>
          </>
        }
      >
        <div className={styles.presets}>
          {PRESETS.map((minutes) => (
            <button
              key={minutes}
              type="button"
              className={`${styles.preset} ${timedMinutes === minutes ? styles.presetActive : ""}`}
              onClick={() => setTimedMinutes(minutes)}
            >
              {formatPreset(minutes)}
            </button>
          ))}
        </div>

        <Field
          label={t("users.minutes")}
          htmlFor="timed-minutes"
          hint={t("users.minutes_hint", { max: formattedMax })}
        >
          <Input
            id="timed-minutes"
            type="number"
            min={1}
            max={MAX_MINUTES}
            value={timedMinutes}
            onChange={(event) => setTimedMinutes(Number(event.target.value))}
            className={styles.mono}
          />
        </Field>

        {activeGrant && (
          <p className={styles.dialogWarning}>
            {t("users.active_timer_warning", {
              remaining: formatRemaining(activeGrant.remaining_seconds),
            })}
          </p>
        )}
        {!activeGrant && timedUser && (
          <p className={styles.dialogText}>{t("users.timed_hint")}</p>
        )}
        {timedError && <p className={styles.dialogError}>{timedError}</p>}
      </Dialog>

      <Dialog
        open={dockerPending !== null}
        onOpenChange={(open) => {
          if (!open) setDockerPending(null);
        }}
        size="sm"
        title={
          dockerPending?.enabled
            ? t("users.docker_grant_title")
            : t("users.docker_revoke_title")
        }
        description={
          dockerPending
            ? dockerPending.enabled
              ? t("users.docker_grant_description", { name: dockerPending.user.name })
              : t("users.docker_revoke_description", { name: dockerPending.user.name })
            : undefined
        }
        footer={
          <>
            <Button onClick={() => setDockerPending(null)} disabled={setDocker.isPending}>
              {t("common.cancel")}
            </Button>
            <Button
              variant={dockerPending?.enabled ? "primary" : "danger"}
              onClick={() => void confirmDockerAction()}
              loading={setDocker.isPending}
            >
              {dockerPending?.enabled ? t("users.grant") : t("users.revoke")}
            </Button>
          </>
        }
      >
        <p className={styles.dialogWarning}>{t("users.docker_warning")}</p>
        <p className={styles.dialogText}>{t("users.dialog_change_hint")}</p>
        {dockerPending?.user.name === hostUsername && (
          <p className={styles.dialogWarning}>{t("users.dialog_self_warning")}</p>
        )}
        {dockerError && <p className={styles.dialogError}>{dockerError}</p>}
      </Dialog>
    </div>
  );
}
