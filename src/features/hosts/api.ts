import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { ipc } from "@/lib/ipc";
import type {
  DiskUsage,
  DockerAction,
  DockerContainer,
  DockerLogs,
  Host,
  HostCapabilities,
  HostInput,
  PendingPermissionRequest,
  RemoteDir,
  RequestStatus,
  RequestsReport,
  RemoteJob,
  SshConfigPreview,
  SystemUsersReport,
  TimedSudoGrant,
} from "@/lib/types";

export const hostsKey = ["hosts"] as const;

export function useHosts() {
  return useQuery({
    queryKey: hostsKey,
    queryFn: () => ipc<Host[]>("list_hosts"),
  });
}

export function hostCapabilitiesKey(hostId: string) {
  return ["host-capabilities", hostId] as const;
}

export function useHostCapabilities(hostId: string) {
  return useQuery({
    queryKey: hostCapabilitiesKey(hostId),
    queryFn: () => ipc<HostCapabilities>("get_host_capabilities", { hostId }),
    staleTime: 5 * 60 * 1000,
  });
}

export function useHostCapabilitiesMap(hosts: Host[]) {
  const results = useQueries({
    queries: hosts.map((host) => ({
      queryKey: hostCapabilitiesKey(host.id),
      queryFn: () => ipc<HostCapabilities>("get_host_capabilities", { hostId: host.id }),
      staleTime: 5 * 60 * 1000,
    })),
  });
  const map = new Map<string, HostCapabilities>();
  hosts.forEach((host, index) => {
    const caps = results[index]?.data;
    if (caps) map.set(host.id, caps);
  });
  return map;
}

export function useRefreshHostCapabilities() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (hostId: string) =>
      ipc<HostCapabilities>("refresh_host_capabilities", { hostId }),
    onSuccess: (_caps, hostId) => {
      void queryClient.invalidateQueries({ queryKey: hostCapabilitiesKey(hostId) });
      void queryClient.invalidateQueries({ queryKey: hostsKey });
    },
  });
}

export function usePermissionRequests(hostId: string) {
  return useQuery({
    queryKey: ["permission-requests", hostId],
    queryFn: () => ipc<PendingPermissionRequest[]>("list_permission_requests", { hostId }),
  });
}

export function useAllPermissionRequests(hosts: Host[]) {
  const results = useQueries({
    queries: hosts.map((host) => ({
      queryKey: ["permission-requests", host.id],
      queryFn: () =>
        ipc<PendingPermissionRequest[]>("list_permission_requests", { hostId: host.id }),
    })),
  });
  const map = new Map<string, PendingPermissionRequest[]>();
  hosts.forEach((host, index) => {
    const data = results[index]?.data;
    if (data && data.length > 0) map.set(host.id, data);
  });
  return map;
}

export function useCheckPermissionRequests(hostId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => ipc<RequestsReport>("check_permission_requests", { hostId }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["permission-requests"] });
      void queryClient.invalidateQueries({ queryKey: ["host-capabilities"] });
    },
  });
}

export function useRespondPermissionRequest(hostId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      username,
      permission,
      approved,
      durationMinutes,
    }: {
      username: string;
      permission: string;
      approved: boolean;
      durationMinutes?: number;
    }) =>
      ipc<void>("respond_permission_request", {
        hostId,
        username,
        permission,
        approved,
        durationMinutes: durationMinutes ?? 60,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["permission-requests", hostId] });
      void queryClient.invalidateQueries({ queryKey: ["host-capabilities", hostId] });
    },
  });
}

export function useRequestStatus(hostId: string) {
  return useQuery({
    queryKey: ["request-status", hostId],
    queryFn: () => ipc<RequestStatus | null>("get_permission_request_status", { hostId }),
  });
}

export function useCreatePermissionRequest(hostId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      permission,
      durationMinutes,
      message,
    }: {
      permission: string;
      durationMinutes: number;
      message: string;
    }) =>
      ipc<void>("create_permission_request", {
        hostId,
        permission,
        durationMinutes,
        message,
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["request-status", hostId] }),
  });
}

export function useCancelPermissionRequest(hostId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => ipc<void>("cancel_permission_request", { hostId }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["request-status", hostId] }),
  });
}

export function useCreateHost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: HostInput) => ipc<Host>("create_host", { input }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: hostsKey }),
  });
}

export function useUpdateHost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: HostInput }) =>
      ipc<Host>("update_host", { id, input }),
    onSuccess: (_host, { id }) => {
      void queryClient.invalidateQueries({ queryKey: hostsKey });
      void queryClient.invalidateQueries({ queryKey: hostCapabilitiesKey(id) });
    },
  });
}

export function useDeleteHost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => ipc<void>("delete_host", { id }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: hostsKey }),
  });
}

export function useDeleteHosts() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => ipc<number>("delete_hosts", { ids }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: hostsKey }),
  });
}

export function useSshConfigPreview(enabled: boolean) {
  return useQuery({
    queryKey: ["ssh-config", "preview"],
    queryFn: () => ipc<SshConfigPreview>("read_ssh_config"),
    enabled,
  });
}

export function useExportSshConfig(enabled: boolean) {
  return useQuery({
    queryKey: ["ssh-config", "export"],
    queryFn: () => ipc<string>("export_ssh_config"),
    enabled,
  });
}

export function useImportHosts() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (inputs: HostInput[]) => {
      const created: Host[] = [];
      for (const input of inputs) {
        created.push(await ipc<Host>("create_host", { input }));
      }
      return created;
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: hostsKey }),
  });
}

export function useSystemUsers(hostId: string) {
  return useQuery({
    queryKey: ["system-users", hostId],
    queryFn: () => ipc<SystemUsersReport>("list_system_users", { id: hostId }),
  });
}

export function useSetUserSudo(hostId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ username, enabled }: { username: string; enabled: boolean }) =>
      ipc<void>("set_user_sudo", { hostId, username, enabled }),
    onSuccess: () =>
      void queryClient.invalidateQueries({ queryKey: ["system-users", hostId] }),
  });
}

export function useTimedSudo(hostId: string) {
  return useQuery({
    queryKey: ["timed-sudo", hostId],
    queryFn: () => ipc<TimedSudoGrant[]>("list_timed_sudo", { hostId }),
    refetchInterval: 60_000,
  });
}

export function useGrantTimedSudo(hostId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ username, minutes }: { username: string; minutes: number }) =>
      ipc<void>("grant_timed_sudo", { hostId, username, minutes }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["timed-sudo", hostId] });
      void queryClient.invalidateQueries({ queryKey: ["system-users", hostId] });
    },
  });
}

export function useCancelTimedSudo(hostId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (username: string) => ipc<void>("cancel_timed_sudo", { hostId, username }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["timed-sudo", hostId] });
      void queryClient.invalidateQueries({ queryKey: ["system-users", hostId] });
    },
  });
}

export function useRemoteJobs(hostId: string) {
  return useQuery({
    queryKey: ["remote-jobs", hostId],
    queryFn: () => ipc<RemoteJob[]>("list_remote_jobs", { hostId }),
  });
}

export function useCreateRemoteJob(hostId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      name,
      command,
      runAt,
    }: {
      name: string;
      command: string;
      runAt: number;
    }) => ipc<string>("create_remote_job", { hostId, name, command, runAt }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["remote-jobs", hostId] }),
  });
}

export function useCancelRemoteJob(hostId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (jobId: string) => ipc<void>("cancel_remote_job", { hostId, jobId }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["remote-jobs", hostId] }),
  });
}

export function useRunRemoteJobNow(hostId: string) {
  return useMutation({
    mutationFn: (jobId: string) => ipc<void>("run_remote_job_now", { hostId, jobId }),
  });
}

export function useRemoteJobLogs(hostId: string, jobId: string | null) {
  return useQuery({
    queryKey: ["remote-job-logs", hostId, jobId],
    queryFn: () => ipc<string>("remote_job_logs", { hostId, jobId }),
    enabled: jobId !== null,
  });
}

export function useRemoteDir(hostId: string, path: string) {
  return useQuery({
    queryKey: ["remote-dir", hostId, path],
    queryFn: () => ipc<RemoteDir>("list_remote_dir", { hostId, path }),
  });
}

export function useRemoteFileContent(hostId: string, path: string | null) {
  return useQuery({
    queryKey: ["remote-file", hostId, path],
    queryFn: () => ipc<string>("read_remote_file", { hostId, path }),
    enabled: path !== null,
  });
}

export function useWriteRemoteFile(hostId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ path, content }: { path: string; content: string }) =>
      ipc<void>("write_remote_file", { hostId, path, content }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["remote-file", hostId] }),
  });
}

function invalidateRemoteDir(queryClient: ReturnType<typeof useQueryClient>, hostId: string) {
  void queryClient.invalidateQueries({ queryKey: ["remote-dir", hostId] });
}

export function useCreateRemoteFile(hostId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ parentPath, name }: { parentPath: string; name: string }) =>
      ipc<string>("create_remote_file", { hostId, parentPath, name }),
    onSuccess: () => invalidateRemoteDir(queryClient, hostId),
  });
}

export function useCreateRemoteDir(hostId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ parentPath, name }: { parentPath: string; name: string }) =>
      ipc<string>("create_remote_dir", { hostId, parentPath, name }),
    onSuccess: () => invalidateRemoteDir(queryClient, hostId),
  });
}

export function useRenameRemotePath(hostId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ path, newName }: { path: string; newName: string }) =>
      ipc<string>("rename_remote_path", { hostId, path, newName }),
    onSuccess: () => {
      invalidateRemoteDir(queryClient, hostId);
      void queryClient.invalidateQueries({ queryKey: ["remote-file", hostId] });
    },
  });
}

export function useDeleteRemotePath(hostId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (path: string) => ipc<void>("delete_remote_path", { hostId, path }),
    onSuccess: () => {
      invalidateRemoteDir(queryClient, hostId);
      void queryClient.invalidateQueries({ queryKey: ["remote-file", hostId] });
    },
  });
}

export function useUploadRemoteFile(hostId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      localPath,
      remoteDir,
      transferId,
    }: {
      localPath: string;
      remoteDir: string;
      transferId: string;
    }) => ipc<string>("upload_remote_file", { hostId, localPath, remoteDir, transferId }),
    onSuccess: () => invalidateRemoteDir(queryClient, hostId),
  });
}

export function useDownloadRemoteFile(hostId: string) {
  return useMutation({
    mutationFn: ({
      remotePath,
      localPath,
      transferId,
    }: {
      remotePath: string;
      localPath: string;
      transferId: string;
    }) => ipc<number>("download_remote_file", { hostId, remotePath, localPath, transferId }),
  });
}

export function useDiskUsage(hostId: string) {
  return useQuery({
    queryKey: ["disk-usage", hostId],
    queryFn: () => ipc<DiskUsage>("get_disk_usage", { id: hostId }),
    refetchInterval: 30 * 60 * 1000,
  });
}

export function useDockerContainers(hostId: string) {
  return useQuery({
    queryKey: ["docker-containers", hostId],
    queryFn: () => ipc<DockerContainer[]>("list_docker_containers", { hostId }),
    refetchInterval: 20_000,
  });
}

export function useDockerLogs(hostId: string, container: string | null, tail: number) {
  return useQuery({
    queryKey: ["docker-logs", hostId, container, tail],
    queryFn: () => ipc<DockerLogs>("get_docker_container_logs", { hostId, container, tail }),
    enabled: container !== null,
  });
}

export function useDockerAction(hostId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      container,
      action,
      force,
    }: {
      container: string;
      action: DockerAction;
      force?: boolean;
    }) => ipc<void>("docker_container_action", { hostId, container, action, force: force ?? false }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["docker-containers", hostId] });
      void queryClient.invalidateQueries({ queryKey: ["docker-logs", hostId] });
    },
  });
}

export function useSetDockerGroup(hostId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ username, enabled }: { username: string; enabled: boolean }) =>
      ipc<void>("set_docker_group_access", { hostId, username, enabled }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["system-users", hostId] });
      void queryClient.invalidateQueries({ queryKey: ["docker-containers", hostId] });
    },
  });
}
