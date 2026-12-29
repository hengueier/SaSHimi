import { AlertTriangle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { formatBytes } from "@/i18n/locales";
import styles from "./DiskUsageBar.module.scss";

interface DiskUsageBarProps {
  usage: { total: number; used: number; percent: number } | null;
  error: boolean;
  compact?: boolean;
}

export function DiskUsageBar({ usage, error, compact = false }: DiskUsageBarProps) {
  const { t, i18n } = useTranslation();

  if (error || !usage) {
    return (
      <div className={`${styles.barContainer} ${compact ? styles.compact : ""}`}>
        <div className={styles.barTrack}>
          <div className={styles.barFill} />
        </div>
        <span className={styles.label}>{t("hosts.disk_unavailable")}</span>
        {compact && (
          <span className={styles.meta}>{t("hosts.disk_unavailable_short")}</span>
        )}
      </div>
    );
  }

  const { total, used, percent } = usage;
  const isAlert = percent > 85;

  let barColor: string;
  if (percent > 85) barColor = styles.barDanger;
  else if (percent > 70) barColor = styles.barWarning;
  else barColor = styles.barOk;

  return (
    <div className={`${styles.barContainer} ${compact ? styles.compact : ""}`}>
      <div className={styles.barTrack}>
        <div className={`${styles.barFill} ${barColor}`} style={{ width: `${percent}%` }} />
      </div>
      <div className={styles.barInfo}>
        <span className={styles.label}>
          {percent}%
          {isAlert && (
            <AlertTriangle size={12} className={styles.alertIcon} aria-label={t("hosts.disk_alert")} />
          )}
        </span>
        <span className={styles.meta}>
          {formatBytes(used, i18n.resolvedLanguage ?? i18n.language)} / {formatBytes(total, i18n.resolvedLanguage ?? i18n.language)}
        </span>
      </div>
    </div>
  );
}
