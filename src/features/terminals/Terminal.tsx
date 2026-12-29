import { useEffect, useRef, useState } from "react";
import { Terminal as XTerm } from "xterm";
import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import "xterm/css/xterm.css";
import { ipc } from "@/lib/ipc";
import { errorMessage } from "@/lib/ipc";
import styles from "./TerminalsPage.module.scss";

interface TerminalProps {
  sessionId: string;
}

export function Terminal({ sessionId }: TerminalProps) {
  const termRef = useRef<HTMLDivElement | null>(null);
  const terminalRef = useRef<XTerm | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const container = termRef.current;
    if (!container) return;

    const term = new XTerm({
      cursorBlink: true,
      fontSize: 14,
      fontFamily: '"JetBrains Mono Nerd Font", "JetBrains Mono", monospace',
      theme: {
        background: "#0f172a",
        foreground: "#e2e8f0",
      },
      allowProposedApi: true,
    });
    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.loadAddon(new WebLinksAddon());
    term.open(container!);
    fitAddon.fit();

    terminalRef.current = term;
    fitAddonRef.current = fitAddon;

    let unlisten: (() => void) | null = null;

    async function listenForOutput() {
      if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
        const { listen } = await import("@tauri-apps/api/event");
        unlisten = await listen("terminal-output", (event) => {
          const payload = event.payload as { sessionId: string; data: string };
          if (payload.sessionId === sessionId) {
            term.write(payload.data);
          }
        });
      }
    }
    listenForOutput();

    term.onData((data: string) => {
      ipc<void>("terminal_input", { sessionId, data }).catch((err) => {
        setError(errorMessage(err));
      });
    });

    const handleResize = () => {
      fitAddonRef.current?.fit();
    };

    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      unlisten?.();
      term.dispose();
      terminalRef.current = null;
      fitAddonRef.current = null;
      ipc<void>("terminal_close", { sessionId }).catch(() => {});
    };
  }, [sessionId]);

  return (
    <div
      ref={termRef}
      className={styles.terminalContainer}
    >
      {error && (
        <div className={styles.terminalError}>
          {error}
        </div>
      )}
    </div>
  );
}
