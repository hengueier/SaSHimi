import { useState, type ReactNode } from "react";
import {
  KeyRound,
  ScrollText,
  Server,
  Settings,
  TerminalSquare,
  type LucideIcon,
} from "lucide-react";
import markUrl from "@/assets/sashimi-mark.svg";
import { isTauri } from "@/lib/ipc";
import { applyTheme, getStoredTheme, themes, type ThemeId } from "@/lib/themes";
import styles from "./AppShell.module.scss";

interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
}

const navItems: NavItem[] = [
  { id: "hosts", label: "Máquinas", icon: Server },
  { id: "runner", label: "Execuções", icon: TerminalSquare },
  { id: "keys", label: "Chaves SSH", icon: KeyRound },
  { id: "snippets", label: "Snippets", icon: ScrollText },
  { id: "settings", label: "Configurações", icon: Settings },
];

interface AppShellProps {
  active: string;
  onNavigate: (id: string) => void;
  children: ReactNode;
}

export function AppShell({ active, onNavigate, children }: AppShellProps) {
  const [theme, setTheme] = useState<ThemeId>(() => getStoredTheme());

  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar}>
        <div className={styles.brand}>
          <img src={markUrl} className={styles.brandMark} alt="" aria-hidden="true" />
          <span>SaSHimi</span>
        </div>

        <nav className={styles.nav} aria-label="Seções">
          {navItems.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={`${styles.navItem} ${id === active ? styles.navItemActive : ""}`}
              onClick={() => onNavigate(id)}
            >
              <Icon size={15} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className={styles.footer}>
          <div className={styles.footerMeta}>
            <span className={styles.version}>v0.1.3</span>
            {!isTauri() && <span className={styles.demo}>modo demo</span>}
          </div>
          <select
            className={styles.themeSelect}
            value={theme}
            onChange={(event) => {
              const id = event.target.value as ThemeId;
              setTheme(id);
              applyTheme(id);
            }}
            aria-label="Tema"
          >
            {themes.map(({ id, label, mode }) => (
              <option key={id} value={id}>
                {label} · {mode === "dark" ? "escuro" : "claro"}
              </option>
            ))}
          </select>
        </div>
      </aside>

      <main className={styles.main}>{children}</main>
    </div>
  );
}
