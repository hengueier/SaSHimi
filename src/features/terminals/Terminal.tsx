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
    term.open(container);
    fitAddon.fit();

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

    const sendSize = (rows: number, cols: number) => {
      if (rows > 0 && cols > 0) {
        void ipc<void>("terminal_resize", { sessionId, rows, cols }).catch(() => {});
      }
    };

    const initialSize = { rows: term.rows, cols: term.cols };
    sendSize(initialSize.rows, initialSize.cols);
    const resizeDisposable = term.onResize(({ rows, cols }) => sendSize(rows, cols));

    term.onData((data: string) => {
      ipc<void>("terminal_input", { sessionId, data }).catch((err) => {
        setError(errorMessage(err));
      });
    });

    const handleResize = () => fitAddon.fit();
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      resizeDisposable.dispose();
      unlisten?.();
      term.dispose();
    };
  }, [sessionId]);

  return (
    <div ref={termRef} className={styles.terminalContainer}>
      {error && (
        <div className={styles.terminalError}>{error}</div>
      )}
    </div>
  );
}
