import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  KeyRound,
  ScrollText,
  Server,
  Settings,
  Terminal,
  TerminalSquare,
  type LucideIcon,
} from "lucide-react";
import markUrl from "@/assets/sashimi-mark.svg";
import { isTauri } from "@/lib/ipc";
import { applyTheme, getStoredTheme, themes, type ThemeId } from "@/lib/themes";
import pkg from "../../package.json";
import styles from "./AppShell.module.scss";

interface NavItem {
  id: string;
  labelKey: "nav.hosts" | "nav.runner" | "nav.keys" | "nav.snippets" | "nav.settings" | "nav.terminals";
  icon: LucideIcon;
  enabled: boolean;
}

const navItems: NavItem[] = [
  { id: "hosts", labelKey: "nav.hosts", icon: Server, enabled: true },
  { id: "runner", labelKey: "nav.runner", icon: TerminalSquare, enabled: true },
  { id: "keys", labelKey: "nav.keys", icon: KeyRound, enabled: true },
  { id: "snippets", labelKey: "nav.snippets", icon: ScrollText, enabled: true },
  { id: "settings", labelKey: "nav.settings", icon: Settings, enabled: true },
  { id: "terminals", labelKey: "nav.terminals", icon: Terminal, enabled: true },
];

function terminalAvailable(): boolean {
  if (typeof navigator === "undefined") return true;
  const hint = `${navigator.platform} ${navigator.userAgent}`;
  return !/win32|windows|macintosh|darwin/i.test(hint);
}

interface AppShellProps {
  active: string;
  onNavigate: (id: string) => void;
  children: ReactNode;
}

export function AppShell({ active, onNavigate, children }: AppShellProps) {
  const { t } = useTranslation();
  const [theme, setTheme] = useState<ThemeId>(() => getStoredTheme());
  const visibleNavItems = terminalAvailable()
    ? navItems
    : navItems.filter((item) => item.id !== "terminals");

  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar}>
        <div className={styles.brand}>
          <img src={markUrl} className={styles.brandMark} alt="" aria-hidden="true" />
          <span>SaSHimi</span>
        </div>

        <nav className={styles.nav} aria-label={t("nav.sections")}>
          {visibleNavItems.map(({ id, labelKey, icon: Icon, enabled }) => (
            <button
              key={id}
              type="button"
              className={`${styles.navItem} ${id === active ? styles.navItemActive : ""}`}
              disabled={!enabled}
              title={enabled ? undefined : t("app.soon")}
              onClick={() => {
                if (enabled) onNavigate(id);
              }}
            >
              <Icon size={15} aria-hidden="true" />
              <span>{t(labelKey)}</span>
              {!enabled && <span className={styles.soon}>{t("app.soon_lower")}</span>}
            </button>
          ))}
        </nav>

        <div className={styles.footer}>
          <div className={styles.footerMeta}>
            <span className={styles.version}>v{pkg.version}</span>
            {!isTauri() && <span className={styles.demo}>{t("app.demo_mode")}</span>}
          </div>
          <select
            className={styles.themeSelect}
            value={theme}
            onChange={(event) => {
              const id = event.target.value as ThemeId;
              setTheme(id);
              applyTheme(id);
            }}
            aria-label={t("app.theme")}
          >
            {themes.map(({ id, label, mode }) => (
              <option key={id} value={id}>
                {label} · {mode === "dark" ? t("app.theme_dark") : t("app.theme_light")}
              </option>
            ))}
          </select>
        </div>
      </aside>

      <main className={styles.main}>{children}</main>
    </div>
  );
}
