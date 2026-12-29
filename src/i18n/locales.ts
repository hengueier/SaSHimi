import localeData from "./locales.json";

export interface LocaleInfo {
  code: string;
  label: string;
  dir: "ltr" | "rtl";
}

export const defaultLocale = "pt-BR";

export const locales: LocaleInfo[] = localeData as LocaleInfo[];

const LOCALE_STORAGE_KEY = "sashimi:locale";

export function localeInfo(code: string): LocaleInfo {
  return locales.find((locale) => locale.code === code) ?? locales[0];
}

export function isRtl(code: string): boolean {
  return localeInfo(code).dir === "rtl";
}

function languageMatches(candidate: string): string | null {
  const normalized = candidate.replace("_", "-").toLowerCase();
  const exact = locales.find((locale) => locale.code.toLowerCase() === normalized);
  if (exact) return exact.code;
  const base = normalized.split("-")[0];
  if (base === "zh") {
    return /hant|tw|hk|mo/.test(normalized) ? "zh-TW" : "zh-CN";
  }
  const regional = {
    pt: "pt-PT",
    es: "es-ES",
  } as const;
  if (base in regional && normalized !== base) return regional[base as keyof typeof regional];
  if (base === "pt") return "pt-BR";
  if (base === "es") return "es-419";
  return locales.find((locale) => locale.code.toLowerCase().split("-")[0] === base)?.code ?? null;
}

export function normalizeLocale(candidate: string | null | undefined): string | null {
  if (!candidate) return null;
  return languageMatches(candidate);
}

function readStoredLocale(): string | null {
  try {
    return normalizeLocale(localStorage.getItem(LOCALE_STORAGE_KEY));
  } catch {
    return null;
  }
}

function browserLocaleCandidates(): string[] {
  if (typeof navigator === "undefined") return [];
  const languages = navigator.languages?.length ? navigator.languages : [navigator.language];
  return languages.filter(Boolean);
}

export function detectLocale(): string {
  const stored = readStoredLocale();
  if (stored) return stored;
  for (const candidate of browserLocaleCandidates()) {
    const match = normalizeLocale(candidate);
    if (match) return match;
  }
  return defaultLocale;
}

export function storeLocale(locale: string): void {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    void 0;
  }
}

export function applyDocumentLocale(locale: string): void {
  if (typeof document === "undefined") return;
  const info = localeInfo(locale);
  document.documentElement.lang = info.code;
  document.documentElement.dir = info.dir;
}

export function formatDateTime(value: string | number | Date, locale: string): string {
  const date = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "short",
    timeStyle: "medium",
  }).format(date);
}

export function formatBytes(bytes: number, locale: string): string {
  if (bytes === 0) return "0 B";
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  const size = parseFloat((bytes / Math.pow(1024, i)).toFixed(1));
  return new Intl.NumberFormat(locale, {
    style: "decimal",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(size) + " " + sizes[i];
}
