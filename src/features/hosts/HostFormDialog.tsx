import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/ui/Button/Button";
import { Dialog } from "@/ui/Dialog/Dialog";
import { Field } from "@/ui/Field/Field";
import { Input, Select, Textarea } from "@/ui/Input/Input";
import { errorMessage } from "@/lib/ipc";
import type { AuthMethod, Host, HostInput } from "@/lib/types";
import { useCreateHost, useUpdateHost } from "./api";
import styles from "./HostFormDialog.module.scss";

interface HostFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  host: Host | null;
}

interface FormValues {
  label: string;
  hostname: string;
  port: string;
  username: string;
  authMethod: AuthMethod;
  identityFiles: string;
  tags: string;
  notes: string;
}

const emptyValues: FormValues = {
  label: "",
  hostname: "",
  port: "22",
  username: "",
  authMethod: "key",
  identityFiles: "",
  tags: "",
  notes: "",
};

function fromHost(host: Host): FormValues {
  return {
    label: host.label,
    hostname: host.hostname,
    port: String(host.port),
    username: host.username,
    authMethod: host.auth_method,
    identityFiles: host.identity_files.join("\n"),
    tags: host.tags.join(", "),
    notes: host.notes,
  };
}

export function HostFormDialog({ open, onOpenChange, host }: HostFormDialogProps) {
  const { t } = useTranslation();
  const [values, setValues] = useState<FormValues>(emptyValues);
  const [formError, setFormError] = useState<string | null>(null);
  const createHost = useCreateHost();
  const updateHost = useUpdateHost();
  const saving = createHost.isPending || updateHost.isPending;

  useEffect(() => {
    if (open) {
      setValues(host ? fromHost(host) : emptyValues);
      setFormError(null);
    }
  }, [open, host]);

  function set<K extends keyof FormValues>(field: K, value: FormValues[K]) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const port = Number(values.port);
    if (!values.label.trim() || !values.hostname.trim() || !values.username.trim()) {
      setFormError(t("host_form.error_required"));
      return;
    }
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      setFormError(t("host_form.error_port"));
      return;
    }

    const input: HostInput = {
      label: values.label,
      hostname: values.hostname,
      port,
      username: values.username,
      auth_method: values.authMethod,
      key_id: host?.key_id ?? null,
      identity_files: values.identityFiles
        .split(/[\n,]/)
        .map((path) => path.trim())
        .filter(Boolean),
      tags: values.tags
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
      notes: values.notes,
    };

    try {
      if (host) {
        await updateHost.mutateAsync({ id: host.id, input });
      } else {
        await createHost.mutateAsync(input);
      }
      onOpenChange(false);
    } catch (error) {
      setFormError(errorMessage(error));
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={host ? t("host_form.edit_title") : t("host_form.new_title")}
      description={t("host_form.description")}
      footer={
        <>
          <Button onClick={() => onOpenChange(false)} disabled={saving}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="host-form" variant="primary" loading={saving}>
            {host ? t("host_form.save_changes") : t("host_form.add")}
          </Button>
        </>
      }
    >
      <form id="host-form" className={styles.form} onSubmit={handleSubmit}>
        <div className={styles.row}>
          <Field label={t("host_form.label")} htmlFor="host-label">
            <Input
              id="host-label"
              value={values.label}
              onChange={(event) => set("label", event.target.value)}
              placeholder="web-01"
              autoFocus
            />
          </Field>
          <Field label={t("host_form.hostname")} htmlFor="host-hostname">
            <Input
              id="host-hostname"
              value={values.hostname}
              onChange={(event) => set("hostname", event.target.value)}
              placeholder={t("host_form.hostname_placeholder")}
              className={styles.mono}
            />
          </Field>
        </div>

        <div className={styles.row}>
          <Field label={t("host_form.port")} htmlFor="host-port">
            <Input
              id="host-port"
              type="number"
              min={1}
              max={65535}
              value={values.port}
              onChange={(event) => set("port", event.target.value)}
              className={styles.mono}
            />
          </Field>
          <Field label={t("host_form.username")} htmlFor="host-username">
            <Input
              id="host-username"
              value={values.username}
              onChange={(event) => set("username", event.target.value)}
              placeholder="admin"
              className={styles.mono}
            />
          </Field>
        </div>

        <div className={styles.row}>
          <Field
            label={t("host_form.auth")}
            htmlFor="host-auth"
            hint={t("host_form.auth_hint")}
          >
            <Select
              id="host-auth"
              value={values.authMethod}
              onChange={(event) => set("authMethod", event.target.value as AuthMethod)}
            >
              <option value="key">{t("host_form.auth_key")}</option>
              <option value="password">{t("host_form.auth_password")}</option>
            </Select>
          </Field>
          <Field label={t("host_form.tags")} htmlFor="host-tags" hint={t("host_form.tags_hint")}>
            <Input
              id="host-tags"
              value={values.tags}
              onChange={(event) => set("tags", event.target.value)}
              placeholder="prod, web"
            />
          </Field>
        </div>

        <Field
          label={t("host_form.identity_files")}
          htmlFor="host-identity"
          hint={t("host_form.identity_hint")}
        >
          <Textarea
            id="host-identity"
            rows={2}
            value={values.identityFiles}
            onChange={(event) => set("identityFiles", event.target.value)}
            placeholder={"~/.ssh/id_ed25519\n~/.ssh/private"}
            className={styles.mono}
          />
        </Field>

        <Field label={t("host_form.notes")} htmlFor="host-notes">
          <Textarea
            id="host-notes"
            value={values.notes}
            onChange={(event) => set("notes", event.target.value)}
            placeholder={t("host_form.notes_placeholder")}
          />
        </Field>

        {formError && (
          <p className={styles.error} role="alert">
            {formError}
          </p>
        )}
      </form>
    </Dialog>
  );
}
