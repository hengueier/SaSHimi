import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Copy, KeyRound, Plus, RefreshCw, Server, Trash2, Zap } from "lucide-react";
import { Badge } from "@/ui/Badge/Badge";
import { Button } from "@/ui/Button/Button";
import { Dialog } from "@/ui/Dialog/Dialog";
import { EmptyState } from "@/ui/EmptyState/EmptyState";
import { Field } from "@/ui/Field/Field";
import { Input, Select } from "@/ui/Input/Input";
import { errorMessage } from "@/lib/ipc";
import { useHosts } from "@/features/hosts/api";
import type { LocalSshKey } from "@/lib/types";
import { useDeleteSshKey, useGenerateSshKey, useInstallPublicKey, useSshKeys, useTestKeyOnHost } from "./api";
import styles from "./KeysPage.module.scss";

export function KeysPage() {
  const { t } = useTranslation();
  const keys = useSshKeys();
  const hosts = useHosts();
  const generate = useGenerateSshKey();
  const install = useInstallPublicKey();
  const deleteKey = useDeleteSshKey();
  const testKey = useTestKeyOnHost();

  const [generateOpen, setGenerateOpen] = useState(false);
  const [name, setName] = useState("");
  const [comment, setComment] = useState("");
  const [generateError, setGenerateError] = useState<string | null>(null);

  const [installing, setInstalling] = useState<LocalSshKey | null>(null);
  const [hostIds, setHostIds] = useState<ReadonlySet<string>>(new Set());
  const [installError, setInstallError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [deleting, setDeleting] = useState<LocalSshKey | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [testing, setTesting] = useState<LocalSshKey | null>(null);
  const [testHostId, setTestHostId] = useState("");
  const [testResult, setTestResult] = useState<{ tone: "ok" | "error"; message: string } | null>(
    null,
  );

  const hostList = useMemo(() => hosts.data ?? [], [hosts.data]);

  function openGenerate() {
    setName("");
    setComment("");
    setGenerateError(null);
    setGenerateOpen(true);
  }

  function openInstall(key: LocalSshKey) {
    setInstalling(key);
    setHostIds(new Set());
    setInstallError(null);
  }

  function toggleHost(id: string) {
    setHostIds((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  async function submitGenerate() {
    setGenerateError(null);
    try {
      await generate.mutateAsync({ name: name.trim(), comment: comment.trim() });
      setFeedback(t("keys.generated", { name: name.trim() }));
      setGenerateOpen(false);
    } catch (err) {
      setGenerateError(errorMessage(err));
    }
  }

  async function submitInstall() {
    if (!installing) return;
    setInstallError(null);
    try {
      await install.mutateAsync({ publicKey: installing.public_key, hostIds: [...hostIds] });
      setFeedback(t("keys.installed", { name: installing.name, count: hostIds.size }));
      setInstalling(null);
    } catch (err) {
      setInstallError(errorMessage(err));
    }
  }

  async function copy(key: LocalSshKey) {
    try {
      await navigator.clipboard.writeText(key.public_key);
      setFeedback(t("keys.copied", { name: key.name }));
    } catch {
      setFeedback(t("keys.copy_error"));
    }
  }

  function openTest(key: LocalSshKey) {
    setTesting(key);
    setTestHostId(hostList[0]?.id ?? "");
    setTestResult(null);
  }

  async function runTest() {
    if (!testing || !testHostId) return;
    setTestResult(null);
    try {
      const check = await testKey.mutateAsync({ hostId: testHostId, keyName: testing.name });
      setTestResult({
        tone: "ok",
        message: t("keys.test_ok", { latency: check.latency_ms }),
      });
    } catch (err) {
      setTestResult({ tone: "error", message: errorMessage(err) });
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteError(null);
    try {
      await deleteKey.mutateAsync(deleting.name);
      setFeedback(t("keys.removed", { name: deleting.name }));
      setDeleting(null);
    } catch (err) {
      setDeleteError(errorMessage(err));
    }
  }

  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>{t("keys.title")}</h1>
          <p className={styles.subtitle}>{t("keys.subtitle")}</p>
        </div>
        <Button variant="primary" onClick={openGenerate}>
          <Plus size={14} aria-hidden="true" />
          {t("keys.generate")}
        </Button>
      </header>

      {feedback && <p className={styles.feedback}>{feedback}</p>}

      {keys.isLoading && <p className={styles.muted}>{t("keys.loading")}</p>}

      {keys.isError && (
        <div className={styles.errorBox}>
          <span>{t("keys.list_error", { error: errorMessage(keys.error) })}</span>
          <Button size="sm" onClick={() => void keys.refetch()}>
            <RefreshCw size={13} aria-hidden="true" />
            {t("common.retry")}
          </Button>
        </div>
      )}

      {keys.data && keys.data.length === 0 && (
        <EmptyState
          icon={KeyRound}
          title={t("keys.empty_title")}
          description={t("keys.empty_description")}
          action={
            <Button variant="primary" onClick={openGenerate}>
              <Plus size={14} aria-hidden="true" />
              {t("keys.generate")}
            </Button>
          }
        />
      )}

      <div className={styles.list}>
        {keys.data?.map((key) => {
          const inUse = hostList.filter((host) =>
            host.identity_files.some((path) => path.split("/").pop() === key.name),
          ).length;
          return (
            <article key={key.name} className={styles.keyCard}>
              <span className={styles.keyIcon}>
                <KeyRound size={16} aria-hidden="true" />
              </span>
              <div className={styles.keyMain}>
                <div className={styles.keyTitle}>
                  <span className={styles.keyName}>{key.name}</span>
                  {key.comment && <Badge>{key.comment}</Badge>}
                  {inUse > 0 && (
                    <Badge tone="warning">{t("keys.in_use", { count: inUse })}</Badge>
                  )}
                </div>
                <span className={styles.fingerprint}>{key.fingerprint}</span>
                <span className={styles.publicKey}>{key.public_key}</span>
              </div>
              <div className={styles.actions}>
                <Button size="sm" variant="ghost" onClick={() => void copy(key)}>
                  <Copy size={13} aria-hidden="true" />
                  {t("keys.copy")}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => openTest(key)}
                  disabled={hostList.length === 0}
                >
                  <Zap size={13} aria-hidden="true" />
                  {t("keys.test")}
                </Button>
                <Button size="sm" onClick={() => openInstall(key)}>
                  <Server size={13} aria-hidden="true" />
                  {t("keys.install")}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={t("keys.delete_label", { name: key.name })}
                  title={t("keys.delete_title")}
                  onClick={() => {
                    setDeleteError(null);
                    setDeleting(key);
                  }}
                >
                  <Trash2 size={13} aria-hidden="true" />
                </Button>
              </div>
            </article>
          );
        })}
      </div>

      <Dialog
        open={generateOpen}
        onOpenChange={setGenerateOpen}
        title={t("keys.generate_title")}
        description={t("keys.generate_description")}
        size="sm"
        footer={
          <>
            <Button onClick={() => setGenerateOpen(false)} disabled={generate.isPending}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="primary"
              onClick={() => void submitGenerate()}
              loading={generate.isPending}
              disabled={!name.trim()}
            >
              {t("keys.generate_submit")}
            </Button>
          </>
        }
      >
        <div className={styles.form}>
          <Field
            label={t("keys.file_name")}
            htmlFor="key-name"
            hint={t("keys.file_name_hint")}
          >
            <Input
              id="key-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="id_ed25519_sashimi"
              className={styles.mono}
            />
          </Field>
          <Field label={t("keys.comment")} htmlFor="key-comment" hint={t("keys.comment_hint")}>
            <Input
              id="key-comment"
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              placeholder="sashimi@meu-pc"
            />
          </Field>
          {generateError && <p className={styles.errorText}>{generateError}</p>}
        </div>
      </Dialog>

      <Dialog
        open={installing !== null}
        onOpenChange={(open) => {
          if (!open) setInstalling(null);
        }}
        title={t("keys.install_title", { name: installing?.name ?? "" })}
        description={t("keys.install_description")}
        footer={
          <>
            <Button onClick={() => setInstalling(null)} disabled={install.isPending}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="primary"
              onClick={() => void submitInstall()}
              loading={install.isPending}
              disabled={hostIds.size === 0}
            >
              {t("keys.install_submit", { count: hostIds.size })}
            </Button>
          </>
        }
      >
        <div className={styles.hostPicker}>
          {hostList.map((host) => (
            <label key={host.id} className={styles.hostOption}>
              <input
                type="checkbox"
                className={styles.checkbox}
                checked={hostIds.has(host.id)}
                onChange={() => toggleHost(host.id)}
              />
              <span>{host.label}</span>
              <span className={styles.hostAddress}>{host.hostname}</span>
            </label>
          ))}
          {hostList.length === 0 && <p className={styles.muted}>{t("keys.empty_hosts")}</p>}
        </div>
        {installError && <p className={styles.errorText}>{installError}</p>}
      </Dialog>

      <Dialog
        open={testing !== null}
        onOpenChange={(open) => {
          if (!open) setTesting(null);
        }}
        title={t("keys.test_title", { name: testing?.name ?? "" })}
        description={t("keys.test_description")}
        size="sm"
        footer={
          <>
            <Button onClick={() => setTesting(null)} disabled={testKey.isPending}>
              {t("common.close")}
            </Button>
            <Button
              variant="primary"
              onClick={() => void runTest()}
              loading={testKey.isPending}
              disabled={!testHostId}
            >
              {t("keys.test_connection")}
            </Button>
          </>
        }
      >
        <Field label={t("keys.machine")} htmlFor="test-host">
          <Select
            id="test-host"
            value={testHostId}
            onChange={(event) => {
              setTestHostId(event.target.value);
              setTestResult(null);
            }}
          >
            {hostList.map((host) => (
              <option key={host.id} value={host.id}>
                {host.label} · {host.username}@{host.hostname}
              </option>
            ))}
          </Select>
        </Field>
        {testResult && (
          <p
            className={testResult.tone === "ok" ? styles.testOk : styles.errorText}
            role="status"
          >
            {testResult.message}
          </p>
        )}
      </Dialog>

      <Dialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title={t("keys.delete_title")}
        description={
          deleting
            ? t("keys.delete_description", { name: deleting.name })
            : undefined
        }
        size="sm"
        footer={
          <>
            <Button onClick={() => setDeleting(null)} disabled={deleteKey.isPending}>
              {t("common.cancel")}
            </Button>
            <Button variant="danger" onClick={() => void confirmDelete()} loading={deleteKey.isPending}>
              {t("common.delete")}
            </Button>
          </>
        }
      >
        <p className={styles.muted}>{t("keys.delete_hint")}</p>
        {deleteError && <p className={styles.errorText}>{deleteError}</p>}
      </Dialog>
    </section>
  );
}
