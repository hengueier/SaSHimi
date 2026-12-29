import { useTranslation } from "react-i18next";
import { RefreshCw, ShieldCheck } from "lucide-react";
import { Badge } from "@/ui/Badge/Badge";
import { Button } from "@/ui/Button/Button";
import { EmptyState } from "@/ui/EmptyState/EmptyState";
import { changeLocale } from "@/i18n";
import { defaultLocale, formatDateTime, locales, normalizeLocale } from "@/i18n/locales";
import { errorMessage } from "@/lib/ipc";
import type { AuditEvent } from "@/lib/types";
import styles from "./SettingsPage.module.scss";
import { useAuditEvents } from "./api";

export function SettingsPage() {
  const { t, i18n } = useTranslation();
  const events = useAuditEvents();
  const currentLocale =
    normalizeLocale(i18n.resolvedLanguage ?? i18n.language) ?? defaultLocale;

  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>{t("settings.title")}</h1>
          <p className={styles.subtitle}>{t("settings.subtitle")}</p>
        </div>
      </header>

      <section className={styles.section}>
        <header className={styles.sectionHeader}>
          <div>
            <h2 className={styles.sectionTitle}>{t("settings.language")}</h2>
            <p className={styles.sectionHint}>{t("settings.language_hint")}</p>
          </div>
        </header>
        <select
          className={styles.languageSelect}
          value={currentLocale}
          onChange={(event) => void changeLocale(event.target.value)}
          aria-label={t("settings.language")}
        >
          {locales.map((locale) => (
            <option key={locale.code} value={locale.code}>
              {locale.label}
            </option>
          ))}
        </select>
      </section>

      <section className={styles.section}>
        <header className={styles.sectionHeader}>
          <div>
            <h2 className={styles.sectionTitle}>{t("settings.audit_title")}</h2>
            <p className={styles.sectionHint}>{t("settings.audit_hint")}</p>
          </div>
          <Button size="sm" onClick={() => void events.refetch()} loading={events.isFetching}>
            <RefreshCw size={13} aria-hidden="true" />
            {t("common.refresh")}
          </Button>
        </header>

        {events.isLoading && <p className={styles.muted}>{t("settings.loading_events")}</p>}

        {events.isError && (
          <div className={styles.errorBox}>
            <span>{t("common.error_list", { error: errorMessage(events.error) })}</span>
            <Button size="sm" onClick={() => void events.refetch()}>
              {t("common.retry")}
            </Button>
          </div>
        )}

        {events.data && events.data.length === 0 && (
          <EmptyState
            icon={ShieldCheck}
            title={t("settings.empty_title")}
            description={t("settings.empty_description")}
          />
        )}

        {events.data && events.data.length > 0 && (
          <ul className={styles.eventList}>
            {events.data.map((event: AuditEvent) => (
              <li key={event.id} className={styles.event}>
                <Badge tone="accent">{event.action}</Badge>
                <span className={styles.target}>{event.target}</span>
                {event.detail && <span className={styles.detail}>{event.detail}</span>}
                <time className={styles.time}>
                  {formatDateTime(event.created_at, currentLocale)}
                </time>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}
