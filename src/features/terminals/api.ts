import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ipc } from "@/lib/ipc";
import type {
  TerminalClosePayload,
  TerminalInputPayload,
  TerminalSession,
  TerminalSpawnPayload,
} from "@/lib/types";

export const terminalsKey = ["terminals"] as const;

export function useTerminals() {
  return useQuery({
    queryKey: terminalsKey,
    queryFn: () => ipc<TerminalSession[]>("terminal_list"),
  });
}

export function useSpawnTerminal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: TerminalSpawnPayload) =>
      ipc<{ id: string; type: string; label: string }>("terminal_spawn", payload as unknown as Record<string, unknown>),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: terminalsKey }),
  });
}

export function useTerminalInput() {
  return useMutation({
    mutationFn: (payload: TerminalInputPayload) =>
      ipc<void>("terminal_input", payload as unknown as Record<string, unknown>),
  });
}

export function useCloseTerminal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: TerminalClosePayload) =>
      ipc<void>("terminal_close", payload as unknown as Record<string, unknown>),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: terminalsKey }),
  });
}
