import fs from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const locales = JSON.parse(await fs.readFile(path.join(root, "src/i18n/locales.json"), "utf8"));
const defaultLocale = "pt-BR";

const errors = [];

function placeholders(text) {
  return [...text.matchAll(/\{\{[^}]+\}\}/g)].map((match) => match[0]).sort();
}

function codeTags(text) {
  return [...text.matchAll(/<code>[\s\S]*?<\/code>/g)].map((match) => match[0]).sort();
}

async function readCatalog(directory, locale) {
  const file = path.join(directory, `${locale}.json`);
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch (error) {
    errors.push(`${path.relative(root, file)}: ${error.message}`);
    return null;
  }
}

async function checkCatalogSet(name, directory, options) {
  const entries = await fs.readdir(directory);
  const expectedFiles = new Set(locales.map((locale) => `${locale.code}.json`));
  for (const entry of entries) {
    if (entry.endsWith(".json") && !expectedFiles.has(entry)) {
      errors.push(`${name}: unexpected catalog ${entry}`);
    }
  }

  const reference = await readCatalog(directory, defaultLocale);
  if (!reference) return;
  const referenceKeys = Object.keys(reference).sort();
  const referencePlaceholders = Object.fromEntries(
    Object.entries(reference).map(([key, value]) => [key, placeholders(value)]),
  );
  const referenceCode = Object.fromEntries(
    Object.entries(reference).map(([key, value]) => [key, codeTags(value)]),
  );

  for (const locale of locales) {
    const catalog = await readCatalog(directory, locale.code);
    if (!catalog) continue;
    const keys = Object.keys(catalog).sort();
    const missing = referenceKeys.filter((key) => !(key in catalog));
    const extra = keys.filter((key) => !(key in reference));
    if (missing.length > 0) errors.push(`${name}/${locale.code}: missing keys ${missing.join(", ")}`);
    if (extra.length > 0) errors.push(`${name}/${locale.code}: extra keys ${extra.join(", ")}`);

    for (const key of referenceKeys) {
      const value = catalog[key];
      if (typeof value !== "string" || value.trim().length === 0) {
        errors.push(`${name}/${locale.code}: empty value for ${key}`);
        continue;
      }
      if (options.placeholders) {
        const expected = referencePlaceholders[key];
        const actual = placeholders(value);
        if (expected.join("|") !== actual.join("|")) {
          errors.push(`${name}/${locale.code}: placeholder mismatch in ${key}`);
        }
      }
      if (options.codeTags) {
        const expected = referenceCode[key];
        const actual = codeTags(value);
        if (expected.join("|") !== actual.join("|")) {
          errors.push(`${name}/${locale.code}: code tag mismatch in ${key}`);
        }
      }
    }
  }
}

await checkCatalogSet("app", path.join(root, "src/i18n/catalogs"), {
  placeholders: true,
  codeTags: false,
});
await checkCatalogSet("site", path.join(root, "scripts/site-i18n"), {
  placeholders: false,
  codeTags: true,
});

if (errors.length > 0) {
  for (const error of errors) console.error(error);
  process.exit(1);
}

console.log(`i18n ok: ${locales.length} locales match in app and site catalogs`);
