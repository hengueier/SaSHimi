import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import type ptBR from "./catalogs/pt-BR.json";
import {
  applyDocumentLocale,
  defaultLocale,
  detectLocale,
  locales,
  normalizeLocale,
  storeLocale,
} from "./locales";

const catalogModules = import.meta.glob("./catalogs/*.json");

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "translation";
    resources: {
      translation: typeof ptBR;
    };
  }
}

async function loadCatalog(locale: string): Promise<Record<string, string>> {
  const loader = catalogModules[`./catalogs/${locale}.json`];
  if (!loader) return {};
  const module = (await loader()) as { default: Record<string, string> };
  return module.default;
}

let initialized = false;

export async function initI18n() {
  if (initialized) return i18n;
  initialized = true;
  const locale = detectLocale();
  const resources: Record<string, { translation: Record<string, string> }> = {
    [defaultLocale]: { translation: await loadCatalog(defaultLocale) },
  };
  if (locale !== defaultLocale) {
    resources[locale] = { translation: await loadCatalog(locale) };
  }
  await i18n.use(initReactI18next).init({
    resources,
    lng: locale,
    fallbackLng: defaultLocale,
    supportedLngs: locales.map((item) => item.code),
    keySeparator: false,
    interpolation: { escapeValue: false },
    returnNull: false,
  });
  applyDocumentLocale(locale);
  return i18n;
}

export async function changeLocale(candidate: string) {
  const locale = normalizeLocale(candidate) ?? defaultLocale;
  if (!i18n.hasResourceBundle(locale, "translation")) {
    const bundle = await loadCatalog(locale);
    i18n.addResourceBundle(locale, "translation", bundle, true, true);
  }
  await i18n.changeLanguage(locale);
  applyDocumentLocale(locale);
  storeLocale(locale);
}

export default i18n;
