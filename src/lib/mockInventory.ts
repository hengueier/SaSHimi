import i18n from "@/i18n";
import type { Host, HostCapabilities, HostInput, LocalSshKey, Snippet } from "./types";


const STORAGE_KEY = "sashimi:demo-hosts";

function readHosts(): Host[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Host[]) : [];
  } catch {
    return [];
  }
}

function writeHosts(hosts: Host[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(hosts));
}

function timestamp(): string {
  return new Date().toISOString();
}

function hash(value: string): number {
  let result = 0;
  for (let index = 0; index < value.length; index += 1) {
    result = (result * 31 + value.charCodeAt(index)) >>> 0;
  }
  return result;
}

function validate(input: HostInput): void {
  if (!input.label.trim()) throw { message: i18n.t("mock.error_label_required") };
  if (!input.hostname.trim()) throw { message: i18n.t("mock.error_hostname_required") };
  if (!input.username.trim()) throw { message: i18n.t("mock.error_username_required") };
  if (!Number.isInteger(input.port) || input.port < 1 || input.port > 65535) {
    throw { message: i18n.t("mock.error_invalid_port") };
  }
}

const SUDO_OVERRIDES_KEY = "sashimi:demo-sudo-overrides";
const TIMED_SUDO_KEY = "sashimi:demo-timed-sudo";
const REMOTE_JOBS_KEY = "sashimi:demo-remote-jobs";
const DOCKER_GROUPS_KEY = "sashimi:demo-docker-groups";
const DOCKER_STATES_KEY = "sashimi:demo-docker-states";
const DOCKER_REMOVED_KEY = "sashimi:demo-docker-removed";
const SSH_KEYS_KEY = "sashimi:demo-ssh-keys";
const CAPABILITIES_KEY = "sashimi:demo-capabilities";
const REQUESTS_KEY = "sashimi:demo-requests";
const REQUEST_STATUS_KEY = "sashimi:demo-request-status";

function readRecord(key: string): Record<string, boolean | string> {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, boolean | string>;
  } catch {
    return {};
  }
}

function readCapabilities(): Record<string, HostCapabilities> {
  try {
    return JSON.parse(localStorage.getItem(CAPABILITIES_KEY) ?? "{}") as Record<
      string,
      HostCapabilities
    >;
  } catch {
    return {};
  }
}

function computeCapabilities(host: Host): HostCapabilities {
  const seed = hash(host.id);
  const sudoPassword = localStorage.getItem(`sashimi:demo-sudo:${host.id}`) !== null;
  const sudo = sudoPassword ? "password" : seed % 3 === 0 ? "none" : "nopasswd";
  const docker_cli = seed % 5 !== 0;
  const docker_direct = docker_cli && seed % 2 === 0;
  return {
    sudo,
    docker_cli,
    docker_direct,
    checked_at: Math.floor(Date.now() / 1000),
  };
}

function clearCapabilities(hostId: string): void {
  const stored = readCapabilities();
  delete stored[hostId];
  localStorage.setItem(CAPABILITIES_KEY, JSON.stringify(stored));
}

function readRequests(): Record<string, { username: string; permission: string; duration_minutes: number; message: string; created_at: number }> {
  try {
    return JSON.parse(localStorage.getItem(REQUESTS_KEY) ?? "{}") as ReturnType<typeof readRequests>;
  } catch {
    return {};
  }
}

function readRequestStatus(): Record<string, { kind: string; permission: string; status: string | null; expires_at: number | null; message: string }> {
  try {
    return JSON.parse(localStorage.getItem(REQUEST_STATUS_KEY) ?? "{}") as ReturnType<typeof readRequestStatus>;
  } catch {
    return {};
  }
}

const DEMO_CONTAINERS = [
  {
    id: "a1b2c3d4e5f6",
    name: "nginx",
    image: "nginx:1.27-alpine",
    state: "running",
    status: "Up 3 hours",
    health: "healthy",
    exit_code: null,
    started_at: "2026-12-30T07:00:00Z",
    finished_at: null,
    ports: ["0.0.0.0:80->80/tcp", ":::80->80/tcp"],
    restart_policy: "unless-stopped",
  },
  {
    id: "f6e5d4c3b2a1",
    name: "postgres",
    image: "postgres:16",
    state: "running",
    status: "Up 3 hours (unhealthy)",
    health: "unhealthy",
    exit_code: null,
    started_at: "2026-12-30T07:05:00Z",
    finished_at: null,
    ports: ["127.0.0.1:5432->5432/tcp"],
    restart_policy: "always",
  },
  {
    id: "009988776655",
    name: "batch-export",
    image: "local/export:2.1",
    state: "exited",
    status: "Exited (0) 25 minutes ago",
    health: null,
    exit_code: 0,
    started_at: "2026-12-30T09:30:00Z",
    finished_at: "2026-12-30T09:35:00Z",
    ports: [],
    restart_policy: "no",
  },
];
const SNIPPETS_KEY = "sashimi:demo-snippets";

function readSnippets(): Snippet[] {
  try {
    return JSON.parse(localStorage.getItem(SNIPPETS_KEY) ?? "[]") as Snippet[];
  } catch {
    return [];
  }
}

const DEFAULT_DEMO_KEYS: LocalSshKey[] = [
  {
    name: "id_ed25519",
    private_path: "~/.ssh/id_ed25519",
    public_path: "~/.ssh/id_ed25519.pub",
    public_key: "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIDemoSaSHimiKey demo@sashimi",
    fingerprint: "SHA256:demoEd25519SaSHimi",
    comment: "demo@sashimi",
  },
];

function readDemoKeys(): LocalSshKey[] {
  try {
    const raw = localStorage.getItem(SSH_KEYS_KEY);
    return raw ? (JSON.parse(raw) as LocalSshKey[]) : DEFAULT_DEMO_KEYS;
  } catch {
    return DEFAULT_DEMO_KEYS;
  }
}

interface DemoJob {
  id: string;
  name: string;
  command: string;
  runAt: number;
}

function readRemoteJobs(): DemoJob[] {
  try {
    return JSON.parse(localStorage.getItem(REMOTE_JOBS_KEY) ?? "[]") as DemoJob[];
  } catch {
    return [];
  }
}

interface DemoRemoteEntry {
  name: string;
  path: string;
  kind: "dir" | "file";
  size: number;
  content?: string;
}

const REMOTE_FS_KEY = "sashimi:demo-remote-fs";
const DEMO_HOME = "/home/debian";
const DEFAULT_REMOTE_FS: DemoRemoteEntry[] = [
  { name: "logs", path: `${DEMO_HOME}/logs`, kind: "dir", size: 4096 },
  {
    name: "app.log",
    path: `${DEMO_HOME}/logs/app.log`,
    kind: "file",
    size: 34,
    content: "2026-12-24 app iniciado na porta 2222\n",
  },
  {
    name: "app.conf",
    path: `${DEMO_HOME}/app.conf`,
    kind: "file",
    size: 27,
    content: "# demo\nport=2222\nuser=debian\n",
  },
  { name: "backup.tar.gz", path: `${DEMO_HOME}/backup.tar.gz`, kind: "file", size: 1048576 },
];

function normalizeDemoRemotePath(path: string): string {
  const trimmed = path.trim();
  if (!trimmed || trimmed === "~") return DEMO_HOME;
  const expanded = trimmed.startsWith("~/") ? `${DEMO_HOME}/${trimmed.slice(2)}` : trimmed;
  const withoutTrailing = expanded.replace(/\/+$/, "");
  return withoutTrailing || "/";
}

function demoParentPath(path: string): string {
  const index = path.lastIndexOf("/");
  return index <= 0 ? "/" : path.slice(0, index);
}

function readDemoRemoteFs(): DemoRemoteEntry[] {
  try {
    const raw = localStorage.getItem(REMOTE_FS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoRemoteEntry[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    return cloneDefaultRemoteFs();
  }
  return cloneDefaultRemoteFs();
}

function cloneDefaultRemoteFs(): DemoRemoteEntry[] {
  return DEFAULT_REMOTE_FS.map((entry) => ({ ...entry }));
}

function writeDemoRemoteFs(entries: DemoRemoteEntry[]): void {
  localStorage.setItem(REMOTE_FS_KEY, JSON.stringify(entries));
}

function validateDemoName(name: string): void {
  if (!name.trim() || name === "." || name === ".." || name.includes("/")) {
    throw { message: i18n.t("mock.error_invalid_name") };
  }
}

function demoJoin(parent: string, name: string): string {
  return parent === "/" ? `/${name}` : `${parent}/${name}`;
}

function readSudoOverrides(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(SUDO_OVERRIDES_KEY) ?? "{}") as Record<string, boolean>;
  } catch {
    return {};
  }
}

function readTimedSudo(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(TIMED_SUDO_KEY) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
}

function sortHosts(hosts: Host[]): Host[] {
  const locale = i18n.resolvedLanguage ?? i18n.language;
  return [...hosts].sort((a, b) => a.label.localeCompare(b.label, locale, { sensitivity: "base" }));
}

function renderSshConfig(hosts: Host[]): string {
  const used = new Set<string>();
  let output = `# ${i18n.t("mock.generated_ssh_config")}\n`;

  for (const host of hosts) {
    const base =
      (host.label || host.hostname)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "host";
    let alias = base;
    let suffix = 2;
    while (used.has(alias)) {
      alias = `${base}-${suffix}`;
      suffix += 1;
    }
    used.add(alias);

    output += `\nHost ${alias}\n    HostName ${host.hostname}\n    User ${host.username}\n`;
    if (host.port !== 22) {
      output += `    Port ${host.port}\n`;
    }
  }

  return output;
}

export async function mockInvoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const hosts = readHosts();

  switch (command) {
    case "list_hosts":
      return sortHosts(hosts) as T;

    case "get_host": {
      const host = hosts.find((item) => item.id === args?.id);
      if (!host) throw { message: i18n.t("mock.error_host_not_found", { id: String(args?.id) }) };
      return host as T;
    }

    case "create_host": {
      const input = args?.input as HostInput;
      validate(input);
      const now = timestamp();
      const host: Host = {
        ...input,
        id: crypto.randomUUID(),
        host_key_fingerprint: null,
        last_seen_at: null,
        created_at: now,
        updated_at: now,
      };
      writeHosts([...hosts, host]);
      return host as T;
    }

    case "update_host": {
      const input = args?.input as HostInput;
      validate(input);
      const index = hosts.findIndex((item) => item.id === args?.id);
      if (index === -1) {
        throw { message: i18n.t("mock.error_host_not_found", { id: String(args?.id) }) };
      }
      const updated: Host = {
        ...hosts[index],
        ...input,
        updated_at: timestamp(),
      };
      hosts[index] = updated;
      writeHosts(hosts);
      return updated as T;
    }

    case "delete_host": {
      const remaining = hosts.filter((item) => item.id !== args?.id);
      if (remaining.length === hosts.length) {
        throw { message: i18n.t("mock.error_host_not_found", { id: String(args?.id) }) };
      }
      writeHosts(remaining);
      return undefined as T;
    }

    case "delete_hosts": {
      const ids = new Set((args?.ids as string[] | undefined) ?? []);
      const remaining = hosts.filter((item) => !ids.has(item.id));
      writeHosts(remaining);
      return (hosts.length - remaining.length) as T;
    }

    case "read_ssh_config":
      return {
        path: "~/.ssh/config (demo no navegador)",
        entries: [
          {
            alias: "web-demo",
            hostname: "192.168.0.10",
            user: "deploy",
            port: 22,
            identity_files: ["~/.ssh/id_ed25519"],
          },
          {
            alias: "db-demo",
            hostname: "192.168.0.20",
            user: "admin",
            port: 2222,
            identity_files: [],
          },
        ],
      } as T;

    case "export_ssh_config":
      return renderSshConfig(hosts) as T;

    case "save_ssh_config_export":
      return String(args?.path ?? "") as T;

    case "check_host": {
      const host = hosts.find((item) => item.id === args?.id);
      if (!host) throw { message: i18n.t("mock.error_host_not_found", { id: String(args?.id) }) };
      const seed = hash(host.id);
      await new Promise((resolve) => setTimeout(resolve, 250 + (seed % 450)));
      if (seed % 7 === 0) {
        throw { message: i18n.t("mock.error_connection_refused") };
      }
      return {
        host_key_fingerprint: `SHA256:demo-${host.id.slice(0, 8)}`,
        latency_ms: 20 + (seed % 120),
      } as T;
    }

    case "get_host_capabilities": {
      const host = hosts.find((item) => item.id === String(args?.hostId));
      if (!host) throw { message: i18n.t("mock.error_host_not_found", { id: String(args?.hostId) }) };
      return (readCapabilities()[host.id] ?? computeCapabilities(host)) as T;
    }

    case "refresh_host_capabilities": {
      const host = hosts.find((item) => item.id === String(args?.hostId));
      if (!host) throw { message: i18n.t("mock.error_host_not_found", { id: String(args?.hostId) }) };
      const caps = computeCapabilities(host);
      const stored = readCapabilities();
      stored[host.id] = caps;
      localStorage.setItem(CAPABILITIES_KEY, JSON.stringify(stored));
      return caps as T;
    }

    case "create_permission_request": {
      const host = hosts.find((item) => item.id === String(args?.hostId));
      if (!host) throw { message: i18n.t("mock.error_host_not_found", { id: String(args?.hostId) }) };
      const requests = readRequests();
      requests[host.id] = {
        username: host.username,
        permission: String(args?.permission ?? "sudo"),
        duration_minutes: Number(args?.durationMinutes ?? 60),
        message: String(args?.message ?? ""),
        created_at: Math.floor(Date.now() / 1000),
      };
      localStorage.setItem(REQUESTS_KEY, JSON.stringify(requests));
      const statuses = readRequestStatus();
      delete statuses[host.id];
      localStorage.setItem(REQUEST_STATUS_KEY, JSON.stringify(statuses));
      return undefined as T;
    }

    case "get_permission_request_status":
      return (readRequestStatus()[String(args?.hostId)] ?? null) as T;

    case "cancel_permission_request": {
      const requests = readRequests();
      delete requests[String(args?.hostId)];
      localStorage.setItem(REQUESTS_KEY, JSON.stringify(requests));
      const statuses = readRequestStatus();
      delete statuses[String(args?.hostId)];
      localStorage.setItem(REQUEST_STATUS_KEY, JSON.stringify(statuses));
      return undefined as T;
    }

    case "list_permission_requests": {
      const hostId = String(args?.hostId);
      return Object.entries(readRequests())
        .filter(([id]) => id === hostId)
        .map(([id, request]) => ({ host_id: id, ...request })) as T;
    }

    case "check_permission_requests": {
      const hostId = String(args?.hostId);
      const pending = Object.entries(readRequests())
        .filter(([id]) => id === hostId)
        .map(([id, request]) => ({ host_id: id, ...request }));
      return { pending, tampered: [], auto_granted: [] } as T;
    }

    case "respond_permission_request": {
      const hostId = String(args?.hostId);
      const approved = Boolean(args?.approved);
      const permission = String(args?.permission ?? "sudo");
      const statuses = readRequestStatus();
      statuses[hostId] = {
        kind: "receipt",
        permission,
        status: approved ? "granted" : "denied",
        expires_at: approved
          ? Math.floor(Date.now() / 1000) + Number(args?.durationMinutes ?? 60) * 60
          : null,
        message: "",
      };
      localStorage.setItem(REQUEST_STATUS_KEY, JSON.stringify(statuses));
      const requests = readRequests();
      delete requests[hostId];
      localStorage.setItem(REQUESTS_KEY, JSON.stringify(requests));
      if (approved && permission === "sudo") {
        const caps = readCapabilities();
        caps[hostId] = { sudo: "temporary", docker_cli: true, docker_direct: true, checked_at: Math.floor(Date.now() / 1000) };
        localStorage.setItem(CAPABILITIES_KEY, JSON.stringify(caps));
      }
      return undefined as T;
    }

    case "has_sudo_password":
      return (localStorage.getItem(`sashimi:demo-sudo:${String(args?.id)}`) !== null) as T;

    case "set_sudo_password":
      localStorage.setItem(`sashimi:demo-sudo:${String(args?.id)}`, "demo");
      clearCapabilities(String(args?.id));
      return undefined as T;

    case "clear_sudo_password":
      localStorage.removeItem(`sashimi:demo-sudo:${String(args?.id)}`);
      clearCapabilities(String(args?.id));
      return undefined as T;

    case "has_ssh_password":
      return (localStorage.getItem(`sashimi:demo-ssh-pass:${String(args?.id)}`) !== null) as T;

    case "set_ssh_password":
      localStorage.setItem(`sashimi:demo-ssh-pass:${String(args?.id)}`, "demo");
      return undefined as T;

    case "clear_ssh_password":
      localStorage.removeItem(`sashimi:demo-ssh-pass:${String(args?.id)}`);
      return undefined as T;

    case "list_system_users": {
      const overrides = readSudoOverrides();
      const dockerGroups = readRecord(DOCKER_GROUPS_KEY);
      const users = [
          {
            name: "debian",
            uid: 1000,
            gid: 1000,
            shell: "/bin/bash",
            groups: ["debian", "sudo", "docker"],
            in_sudo_group: true,
            sudo_allowed: true,
            sudo_nopasswd: false,
            sudo_detail: "User debian may run the following commands on host:\n    (ALL : ALL) ALL",
          },
          {
            name: "web",
            uid: 1001,
            gid: 1001,
            shell: "/bin/zsh",
            groups: ["web"],
            in_sudo_group: false,
            sudo_allowed: false,
            sudo_nopasswd: false,
            sudo_detail: null,
          },
          {
            name: "git",
            uid: 1002,
            gid: 1002,
            shell: "/usr/bin/git-shell",
            groups: ["git"],
            in_sudo_group: false,
            sudo_allowed: true,
            sudo_nopasswd: true,
            sudo_detail: "User git may run the following commands on host:\n    (root) NOPASSWD: /usr/bin/git",
          },
        ].map((user) => {
          const override = overrides[user.name];
          const inDocker = dockerGroups[user.name] === undefined
            ? user.groups.includes("docker")
            : Boolean(dockerGroups[user.name]);
          const groups = inDocker
            ? user.groups.includes("docker")
              ? user.groups
              : [...user.groups, "docker"]
            : user.groups.filter((group) => group !== "docker");
          return {
            ...user,
            groups,
            sudo_allowed: override ?? user.sudo_allowed,
            in_sudo_group: override ?? user.in_sudo_group,
          };
        });

      return { users, sudo_status_error: null } as T;
    }

    case "set_user_sudo": {
      const overrides = readSudoOverrides();
      overrides[String(args?.username)] = Boolean(args?.enabled);
      localStorage.setItem(SUDO_OVERRIDES_KEY, JSON.stringify(overrides));
      return undefined as T;
    }

    case "list_timed_sudo": {
      const now = Date.now();
      const grants = Object.entries(readTimedSudo())
        .filter(([, expiresAt]) => expiresAt > now)
        .map(([username, expiresAt]) => ({
          username,
          active: true,
          remaining_seconds: Math.round((expiresAt - now) / 1000),
          expires_at: new Date(expiresAt).toISOString(),
        }));
      return grants as T;
    }

    case "grant_timed_sudo": {
      const stored = readTimedSudo();
      stored[String(args?.username)] = Date.now() + Number(args?.minutes ?? 0) * 60_000;
      localStorage.setItem(TIMED_SUDO_KEY, JSON.stringify(stored));
      return undefined as T;
    }

    case "cancel_timed_sudo": {
      const stored = readTimedSudo();
      delete stored[String(args?.username)];
      localStorage.setItem(TIMED_SUDO_KEY, JSON.stringify(stored));
      return undefined as T;
    }

    case "list_remote_jobs": {
      const locale = i18n.resolvedLanguage ?? i18n.language;
      const jobs = readRemoteJobs().map((job) => ({
        id: job.id,
        name: job.name,
        command: job.command,
        calendar: new Date(job.runAt * 1000).toLocaleString(locale),
        active: true,
        next_run: new Date(job.runAt * 1000).toLocaleString(locale),
        last_result: null,
      }));
      return jobs as T;
    }

    case "create_remote_job": {
      const jobs = readRemoteJobs();
      const id = crypto.randomUUID();
      jobs.push({
        id,
        name: String(args?.name ?? "job"),
        command: String(args?.command ?? ""),
        runAt: Number(args?.runAt ?? 0),
      });
      localStorage.setItem(REMOTE_JOBS_KEY, JSON.stringify(jobs));
      return id as T;
    }

    case "cancel_remote_job": {
      const jobs = readRemoteJobs().filter((job) => job.id !== String(args?.jobId));
      localStorage.setItem(REMOTE_JOBS_KEY, JSON.stringify(jobs));
      return undefined as T;
    }

    case "run_remote_job_now":
      return undefined as T;

    case "remote_job_logs":
      return i18n.t("mock.demo_remote_log") as T;

    case "list_ssh_keys":
      return readDemoKeys() as T;

    case "generate_ssh_key": {
      const name = String(args?.name ?? "");
      const comment = String(args?.comment ?? "");
      const keys = readDemoKeys();
      if (keys.some((key) => key.name === name)) {
        throw { message: i18n.t("mock.error_key_exists", { name }) };
      }
      const key: LocalSshKey = {
        name,
        private_path: `~/.ssh/${name}`,
        public_path: `~/.ssh/${name}.pub`,
        public_key: `ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIDemo${name} ${comment}`,
        fingerprint: `SHA256:demo-${name}`,
        comment,
      };
      localStorage.setItem(SSH_KEYS_KEY, JSON.stringify([...keys, key]));
      return key as T;
    }

    case "install_public_key":
      return undefined as T;

    case "delete_ssh_key": {
      const name = String(args?.name ?? "");
      const keys = readDemoKeys();
      const remaining = keys.filter((key) => key.name !== name);
      if (remaining.length === keys.length) {
        throw { message: i18n.t("mock.error_key_not_found", { name }) };
      }
      localStorage.setItem(SSH_KEYS_KEY, JSON.stringify(remaining));
      return undefined as T;
    }

    case "test_key_on_host":
      return { host_key_fingerprint: "SHA256:demo", latency_ms: 42 } as T;

    case "list_snippets":
      return readSnippets() as T;

    case "create_snippet": {
      const input = args?.input as { name: string; command: string };
      const now = timestamp();
      const snippet: Snippet = {
        id: crypto.randomUUID(),
        name: input.name,
        command: input.command,
        created_at: now,
        updated_at: now,
      };
      localStorage.setItem(SNIPPETS_KEY, JSON.stringify([...readSnippets(), snippet]));
      return snippet as T;
    }

    case "update_snippet": {
      const input = args?.input as { name: string; command: string };
      const snippets = readSnippets();
      const index = snippets.findIndex((snippet) => snippet.id === args?.id);
      if (index === -1) {
        throw { message: i18n.t("mock.error_snippet_not_found", { id: String(args?.id) }) };
      }
      const updated: Snippet = {
        ...snippets[index],
        ...input,
        updated_at: timestamp(),
      };
      snippets[index] = updated;
      localStorage.setItem(SNIPPETS_KEY, JSON.stringify(snippets));
      return updated as T;
    }

    case "delete_snippet": {
      const snippets = readSnippets();
      const remaining = snippets.filter((snippet) => snippet.id !== args?.id);
      localStorage.setItem(SNIPPETS_KEY, JSON.stringify(remaining));
      return undefined as T;
    }

    case "list_remote_dir": {
      const path = normalizeDemoRemotePath(String(args?.path ?? "~"));
      const entries = readDemoRemoteFs()
        .filter((entry) => demoParentPath(entry.path) === path)
        .sort((a, b) => {
          if ((a.kind === "dir") !== (b.kind === "dir")) return a.kind === "dir" ? -1 : 1;
          return a.name.localeCompare(b.name);
        })
        .map(({ name, path: entryPath, kind, size }) => ({
          name,
          path: entryPath,
          kind,
          size,
        }));
      return { path, entries } as T;
    }

    case "read_remote_file": {
      const path = normalizeDemoRemotePath(String(args?.path ?? ""));
      const entry = readDemoRemoteFs().find((item) => item.path === path && item.kind === "file");
      if (!entry) throw { message: i18n.t("mock.error_file_not_found") };
      return (entry.content ?? "") as T;
    }

    case "write_remote_file": {
      const path = normalizeDemoRemotePath(String(args?.path ?? ""));
      const content = String(args?.content ?? "");
      const entries = readDemoRemoteFs();
      const existing = entries.find((item) => item.path === path);
      const size = new TextEncoder().encode(content).length;
      if (existing) {
        existing.kind = "file";
        existing.size = size;
        existing.content = content;
      } else {
        entries.push({
          name: path.slice(path.lastIndexOf("/") + 1),
          path,
          kind: "file",
          size,
          content,
        });
      }
      writeDemoRemoteFs(entries);
      return undefined as T;
    }

    case "create_remote_file": {
      const parent = normalizeDemoRemotePath(String(args?.parentPath ?? "~"));
      const name = String(args?.name ?? "");
      validateDemoName(name);
      const entries = readDemoRemoteFs();
      const path = demoJoin(parent, name);
      if (entries.some((entry) => entry.path === path)) {
        throw { message: i18n.t("mock.error_already_exists", { name }) };
      }
      entries.push({ name, path, kind: "file", size: 0, content: "" });
      writeDemoRemoteFs(entries);
      return path as T;
    }

    case "create_remote_dir": {
      const parent = normalizeDemoRemotePath(String(args?.parentPath ?? "~"));
      const name = String(args?.name ?? "");
      validateDemoName(name);
      const entries = readDemoRemoteFs();
      const path = demoJoin(parent, name);
      if (entries.some((entry) => entry.path === path)) {
        throw { message: i18n.t("mock.error_already_exists", { name }) };
      }
      entries.push({ name, path, kind: "dir", size: 4096 });
      writeDemoRemoteFs(entries);
      return path as T;
    }

    case "rename_remote_path": {
      const resolved = normalizeDemoRemotePath(String(args?.path ?? ""));
      const newName = String(args?.newName ?? "");
      validateDemoName(newName);
      const entries = readDemoRemoteFs();
      const entry = entries.find((item) => item.path === resolved);
      if (!entry) throw { message: i18n.t("mock.error_item_not_found") };
      if (entry.name === newName) return entry.path as T;
      const destination = demoJoin(demoParentPath(resolved), newName);
      if (entries.some((item) => item.path === destination)) {
        throw { message: i18n.t("mock.error_already_exists", { name: newName }) };
      }
      const prefix = `${resolved}/`;
      for (const item of entries) {
        if (item.path === resolved) {
          item.name = newName;
          item.path = destination;
        } else if (item.path.startsWith(prefix)) {
          item.path = `${destination}${item.path.slice(resolved.length)}`;
        }
      }
      writeDemoRemoteFs(entries);
      return destination as T;
    }

    case "delete_remote_path": {
      const resolved = normalizeDemoRemotePath(String(args?.path ?? ""));
      if (resolved === "/") throw { message: i18n.t("mock.error_protected_path") };
      const prefix = `${resolved}/`;
      const entries = readDemoRemoteFs();
      const remaining = entries.filter(
        (entry) => entry.path !== resolved && !entry.path.startsWith(prefix),
      );
      writeDemoRemoteFs(remaining);
      return undefined as T;
    }

    case "upload_remote_file": {
      const remoteDir = normalizeDemoRemotePath(String(args?.remoteDir ?? "~"));
      const localPath = String(args?.localPath ?? "");
      const name = localPath.split(/[\\/]/).pop() ?? "";
      validateDemoName(name);
      const entries = readDemoRemoteFs();
      const path = demoJoin(remoteDir, name);
      const existing = entries.find((entry) => entry.path === path);
      if (existing?.kind === "dir") {
        throw { message: i18n.t("mock.error_folder_exists", { name }) };
      }
      if (existing) {
        existing.size = 0;
        existing.content = "";
      } else {
        entries.push({ name, path, kind: "file", size: 0, content: "" });
      }
      writeDemoRemoteFs(entries);
      return path as T;
    }

    case "download_remote_file":
      return 0 as T;

    case "list_audit_events":
      return [
        {
          id: "demo-audit-1",
          action: "grant-sudo",
          target: "debian@192.168.0.10",
          detail: "host=web-demo",
          created_at: new Date().toISOString(),
        },
        {
          id: "demo-audit-2",
          action: "schedule-job",
          target: "job-demo@192.168.0.10",
          detail: "host=web-demo run_at=1800000000",
          created_at: new Date(Date.now() - 3_600_000).toISOString(),
        },
      ] as T;

    case "terminal_spawn": {
      if (args?.type === "ssh") {
        const hostId = String(args?.hostId ?? "");
        const host = hosts.find((item) => item.id === hostId);
        if (!host) throw { message: i18n.t("mock.error_host_not_found", { id: hostId }) };
        const caps = readCapabilities()[host.id] ?? computeCapabilities(host);
        if (caps.sudo === "none") {
          throw { message: i18n.t("capabilities.terminal_admin_only") };
        }
      }
      return {
        id: crypto.randomUUID(),
        type: args?.type,
        label: args?.type === "ssh" ? "SSH: demo-host" : "Local shell",
      } as T;
    }

    case "terminal_input":
      return undefined as T;

    case "terminal_resize":
      return undefined as T;

    case "terminal_close":
      return undefined as T;

    case "terminal_list":
      return [] as T;

    case "list_docker_containers": {
      const states = readRecord(DOCKER_STATES_KEY);
      const removed = readRecord(DOCKER_REMOVED_KEY);
      return DEMO_CONTAINERS.filter((container) => !removed[container.name]).map((container) => {
        const state = states[container.name];
        if (typeof state !== "string") return container;
        const status = state === "running" ? "Up 1 minute" : `Exited (0) 1 minute ago`;
        return {
          ...container,
          state,
          status,
          health: state === "running" ? container.health : null,
          exit_code: state === "running" ? null : 0,
        };
      }) as T;
    }

    case "get_docker_container_logs":
      return {
        container: String(args?.container ?? ""),
        content:
          "2026-12-30T09:35:00.123456789Z ready - started server on 0.0.0.0:80\n2026-12-30T09:36:12.987654321Z GET /health 200 1ms\n2026-12-30T09:37:00.000000001Z GET /api/status 200 4ms",
        truncated: false,
      } as T;

    case "docker_container_action": {
      const container = String(args?.container ?? "");
      const action = String(args?.action ?? "");
      if (action === "remove") {
        const removed = readRecord(DOCKER_REMOVED_KEY);
        removed[container] = true;
        localStorage.setItem(DOCKER_REMOVED_KEY, JSON.stringify(removed));
        return undefined as T;
      }
      const states = readRecord(DOCKER_STATES_KEY);
      const state = action === "stop" ? "exited" : "running";
      states[container] = state;
      localStorage.setItem(DOCKER_STATES_KEY, JSON.stringify(states));
      return undefined as T;
    }

    case "set_docker_group_access": {
      const groups = readRecord(DOCKER_GROUPS_KEY);
      groups[String(args?.username)] = Boolean(args?.enabled);
      localStorage.setItem(DOCKER_GROUPS_KEY, JSON.stringify(groups));
      return undefined as T;
    }

    default:
      throw { message: i18n.t("mock.error_unsupported_command", { command }) };
  }
}
