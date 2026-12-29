import fs from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const siteDir = path.join(root, "site");
const catalogDir = path.join(root, "scripts/site-i18n");
const siteUrl = "https://hengueier.github.io/sashimi";
const defaultLocale = "pt-BR";

const locales = JSON.parse(
  await fs.readFile(path.join(root, "src/i18n/locales.json"), "utf8"),
);

const fingerprint = "1896 424F ABCD B60E F539 A9FA 440C D385 22E6 BCE6";

const terminalLines = [
  '<span class="prompt">$</span> sashimi --check prod-*',
  '<span class="ok">✔</span> prod-web-01     online · 42 ms',
  '<span class="ok">✔</span> prod-db-01      online · 87 ms',
  '<span class="warn">▲</span> prod-cache-01   {{expiry}}',
  '<span class="prompt">$</span> <span class="cursor">▌</span>',
];

const aptCommands = `sudo install -d -m 0755 /etc/apt/keyrings
curl -fsSL https://hengueier.github.io/sashimi/apt/sashimi-archive-keyring.gpg \\
  | sudo tee /etc/apt/keyrings/sashimi-archive-keyring.gpg &gt;/dev/null
echo "deb [signed-by=/etc/apt/keyrings/sashimi-archive-keyring.gpg] https://hengueier.github.io/sashimi/apt stable main" \\
  | sudo tee /etc/apt/sources.list.d/sashimi.list &gt;/dev/null
sudo apt update
sudo apt install sashimi`;

const aptUpgradeCommands = `sudo install -d -m 0755 /etc/apt/keyrings
curl -fsSL https://hengueier.github.io/sashimi/apt/sashimi-archive-keyring.gpg \\
  | sudo tee /etc/apt/keyrings/sashimi-archive-keyring.gpg &gt;/dev/null
echo "deb [signed-by=/etc/apt/keyrings/sashimi-archive-keyring.gpg] https://hengueier.github.io/sashimi/apt stable main" \\
  | sudo tee /etc/apt/sources.list.d/sashimi.list &gt;/dev/null
sudo apt update
sudo apt install sashimi
sudo apt update &amp;&amp; sudo apt upgrade`;

const debCommands = `sudo apt install ./SaSHimi_&lt;versão&gt;_amd64.deb`;

const appImageCommands = `chmod +x SaSHimi_&lt;versão&gt;_amd64.AppImage
./SaSHimi_&lt;versão&gt;_amd64.AppImage`;

const sourceInstallCommands = `sudo apt install libwebkit2gtk-4.1-dev build-essential libssl-dev \\
  libayatana-appindicator3-dev librsvg2-dev openssh-client
npm install
npm run tauri dev
npm run tauri build`;

function attribute(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

async function loadCatalog(locale) {
  const file = path.join(catalogDir, `${locale}.json`);
  return JSON.parse(await fs.readFile(file, "utf8"));
}

function pageUrl(locale, page) {
  const prefix = locale === defaultLocale ? "" : `${locale}/`;
  const suffix = page === "docs" ? "docs/" : "";
  return `${siteUrl}/${prefix}${suffix}`;
}

function localePath(targetLocale, targetPage, currentLocale, currentPage) {
  if (currentPage === "home") {
    const base = currentLocale === defaultLocale ? "./" : "../";
    if (targetPage === "docs") {
      return targetLocale === defaultLocale ? `${base}docs/` : `${base}${targetLocale}/docs/`;
    }
    return targetLocale === defaultLocale ? base : `${base}${targetLocale}/`;
  }
  const base = currentLocale === defaultLocale ? "../" : "../../";
  if (targetPage === "home") {
    return targetLocale === defaultLocale ? base : `${base}${targetLocale}/`;
  }
  if (targetLocale === defaultLocale) {
    return currentLocale === defaultLocale ? "./" : `${base}docs/`;
  }
  return `${base}${targetLocale}/docs/`;
}

function rootPath(targetPage, currentLocale, currentPage) {
  if (currentLocale === defaultLocale) {
    if (currentPage === "home") return targetPage === "docs" ? "docs/" : "./";
    return targetPage === "home" ? "../" : "./";
  }
  if (currentPage === "home") return targetPage === "docs" ? "docs/" : "./";
  return targetPage === "home" ? "../" : "./";
}

function assetPrefix(currentLocale, currentPage) {
  if (currentLocale === defaultLocale) return currentPage === "docs" ? "../" : "";
  return currentPage === "docs" ? "../../" : "../";
}

function languageSwitcher(catalog, locale, page) {
  const options = locales
    .map((item) => {
      const selected = item.code === locale ? " selected" : "";
      const value = localePath(item.code, page, locale, page);
      return `<option value="${value}"${selected}>${attribute(item.label)}</option>`;
    })
    .join("\n            ");
  return `<label class="lang-switcher">
          <span class="visually-hidden">${catalog["site.language"]}</span>
          <select aria-label="${attribute(catalog["site.language"])}" onchange="location.href=this.value">
            ${options}
          </select>
        </label>`;
}

function headLinks(locale, page) {
  const lines = locales.map((item) => {
    const hreflang = item.code;
    const href = pageUrl(item.code, page);
    return `    <link rel="alternate" hreflang="${hreflang}" href="${href}" />`;
  });
  lines.push(
    `    <link rel="alternate" hreflang="x-default" href="${pageUrl(defaultLocale, page)}" />`,
  );
  lines.push(`    <link rel="canonical" href="${pageUrl(locale, page)}" />`);
  return lines.join("\n");
}

function homePage(locale, catalog) {
  const current = locales.find((item) => item.code === locale);
  const prefix = assetPrefix(locale, "home");
  const docsHref = rootPath("docs", locale, "home");
  const expiry = catalog["site.terminal_expiry"];
  const terminal = terminalLines.join("\n").replace("{{expiry}}", expiry);
  const cards = [
    ["ssh", "feature_inventory"],
    ["config", "feature_import"],
    ["run", "feature_batch"],
    ["sudo", "feature_sudo"],
    ["cron", "feature_schedules"],
    ["keys", "feature_keys"],
    ["sftp", "feature_files"],
    ["audit", "feature_audit"],
  ]
    .map(
      ([icon, key]) => `          <article class="card">
            <span class="icon">[${icon}]</span>
            <h3>${catalog[`site.${key}_title`]}</h3>
            <p>${catalog[`site.${key}_body`]}</p>
          </article>`,
    )
    .join("\n");

  return `<!doctype html>
<html lang="${locale}" dir="${current.dir}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${catalog["site.title"]}</title>
    <meta name="description" content="${attribute(catalog["site.description"])}" />
    <link rel="icon" type="image/svg+xml" href="${prefix}assets/sashimi-mark.svg" />
    <link rel="stylesheet" href="${prefix}assets/style.css" />
${headLinks(locale, "home")}
  </head>
  <body>
    <header class="topbar">
      <a class="brand" href="./">
        <img src="${prefix}assets/sashimi-mark.svg" alt="" />
        SaSHimi
      </a>
      <nav>
        <a href="${docsHref}">${catalog["site.nav_docs"]}</a>
        <a href="https://github.com/hengueier/sashimi">${catalog["site.nav_github"]}</a>
        <a href="#apoie">${catalog["site.nav_support"]}</a>
        ${languageSwitcher(catalog, locale, "home")}
      </nav>
    </header>

    <main>
      <section class="hero">
        <img class="hero-logo" src="${prefix}assets/sashimi-mark.svg" alt="${attribute(catalog["site.hero_logo_alt"])}" />
        <p class="eyebrow">Tauri · Rust · React · SSH</p>
        <h1>${catalog["site.hero_h1_line1"]}<br />${catalog["site.hero_h1_line2"]}</h1>
        <p class="lead">
          ${catalog["site.hero_lead"]}
        </p>
        <div class="cta">
          <a class="button primary" href="#instalacao">${catalog["site.hero_install"]}</a>
          <a class="button" href="${docsHref}">${catalog["site.hero_docs"]}</a>
          <a class="button" href="https://github.com/hengueier/sashimi">${catalog["site.hero_github"]}</a>
        </div>

        <pre class="terminal">${terminal}</pre>
      </section>

      <section id="features">
        <h2>${catalog["site.features_h2"]}</h2>
        <p class="section-lead">
          ${catalog["site.features_lead"]}
        </p>
        <div class="grid">
${cards}
        </div>
      </section>

      <section id="instalacao">
        <h2>${catalog["site.install_h2"]}</h2>
        <p class="section-lead">
          ${catalog["site.install_lead"]}
        </p>
        <div class="card">
          <h3>${catalog["site.install_apt_title"]}</h3>
          <pre><code>${aptCommands}</code></pre>
          <p class="muted" style="margin-top: 12px">
            ${catalog["site.install_apt_note"]}
          </p>
        </div>
        <div class="install-grid" style="margin-top: 14px">
          <div class="card">
            <h3>${catalog["site.install_deb_title"]}</h3>
            <pre><code>${debCommands}</code></pre>
          </div>
          <div class="card">
            <h3>${catalog["site.install_appimage_title"]}</h3>
            <pre><code>${appImageCommands}</code></pre>
          </div>
        </div>
        <p class="muted">
          ${catalog["site.install_releases"]}
        </p>
      </section>

      <section class="support" id="apoie">
        <h2>${catalog["site.support_h2"]}</h2>
        <p>
          ${catalog["site.support_body"]}
        </p>
        <div class="cta" style="margin-top: 0">
          <a
            class="button primary"
            href="https://github.com/sponsors/hengueier"
            target="_blank"
            rel="noopener"
          >
            ${catalog["site.support_sponsor"]}
          </a>
          <a
            class="button"
            href="https://github.com/hengueier/sashimi"
            target="_blank"
            rel="noopener"
          >
            ${catalog["site.support_star"]}
          </a>
        </div>
      </section>
    </main>

    <footer>
      SaSHimi © 2026 Hengueier · <a href="https://github.com/hengueier/sashimi/blob/master/LICENSE">MIT</a> ·
      <a href="https://github.com/hengueier/sashimi">${catalog["site.nav_github"]}</a> ·
      <a href="${docsHref}">${catalog["site.footer_docs"]}</a>
    </footer>
  </body>
</html>
`;
}

function docsPage(locale, catalog) {
  const current = locales.find((item) => item.code === locale);
  const prefix = assetPrefix(locale, "docs");
  const homeHref = rootPath("home", locale, "docs");
  const body = catalog["docs.files_body"];

  return `<!doctype html>
<html lang="${locale}" dir="${current.dir}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${catalog["docs.title"]}</title>
    <meta name="description" content="${attribute(catalog["docs.description"])}" />
    <link rel="icon" type="image/svg+xml" href="${prefix}assets/sashimi-mark.svg" />
    <link rel="stylesheet" href="${prefix}assets/style.css" />
${headLinks(locale, "docs")}
  </head>
  <body>
    <header class="topbar">
      <a class="brand" href="${homeHref}">
        <img src="${prefix}assets/sashimi-mark.svg" alt="" />
        SaSHimi
      </a>
      <nav>
        <a href="${homeHref}">${catalog["site.nav_home"]}</a>
        <a href="https://github.com/hengueier/sashimi">${catalog["site.nav_github"]}</a>
        <a href="https://github.com/sponsors/hengueier" target="_blank" rel="noopener">${catalog["site.nav_support"]}</a>
        ${languageSwitcher(catalog, locale, "docs")}
      </nav>
    </header>

    <main class="docs-layout">
      <nav class="docs-nav" aria-label="${attribute(catalog["docs.nav_label"])}">
        <strong>${catalog["docs.nav_title"]}</strong>
        <a href="#instalacao">${catalog["docs.nav_install"]}</a>
        <a href="#primeiro-host">${catalog["docs.nav_first_host"]}</a>
        <a href="#ssh-config">${catalog["docs.nav_ssh_config"]}</a>
        <a href="#runner">${catalog["docs.nav_runner"]}</a>
        <a href="#usuarios">${catalog["docs.nav_users"]}</a>
        <a href="#agendamentos">${catalog["docs.nav_schedules"]}</a>
        <a href="#chaves">${catalog["docs.nav_keys"]}</a>
        <a href="#snippets">${catalog["docs.nav_snippets"]}</a>
        <a href="#arquivos">${catalog["docs.nav_files"]}</a>
        <a href="#seguranca">${catalog["docs.nav_security"]}</a>
        <a href="#fonte">${catalog["docs.nav_source"]}</a>
      </nav>

      <article class="prose">
        <h1>${catalog["docs.nav_title"]}</h1>
        <p>
          ${catalog["docs.intro"]}
        </p>

        <h2 id="instalacao">${catalog["docs.install_h2"]}</h2>
        <h3>${catalog["docs.install_apt_h3"]}</h3>
        <p>
          ${catalog["docs.install_apt_intro"]}
        </p>
        <pre><code>${aptUpgradeCommands}</code></pre>
        <p>
          ${catalog["docs.install_apt_note"]}
        </p>

        <h3>${catalog["docs.install_direct_h3"]}</h3>
        <p>${catalog["docs.install_direct_intro"]}</p>
        <pre><code>${debCommands}

${appImageCommands}</code></pre>
        <p>${catalog["docs.install_requirements"]}</p>

        <h2 id="primeiro-host">${catalog["docs.first_host_h2"]}</h2>
        <ol>
          <li>${catalog["docs.first_host_step1"]}</li>
          <li>${catalog["docs.first_host_step2"]}</li>
          <li>${catalog["docs.first_host_step3"]}</li>
          <li>${catalog["docs.first_host_step4"]}</li>
        </ol>
        <p>
          ${catalog["docs.first_host_status"]}
        </p>

        <h2 id="ssh-config">${catalog["docs.ssh_config_h2"]}</h2>
        <p>
          ${catalog["docs.ssh_config_intro"]}
        </p>
        <ul>
          <li>${catalog["docs.ssh_config_rule1"]}</li>
          <li>${catalog["docs.ssh_config_rule2"]}</li>
          <li>${catalog["docs.ssh_config_rule3"]}</li>
          <li>${catalog["docs.ssh_config_rule4"]}</li>
        </ul>
        <p>${catalog["docs.ssh_config_select"]}</p>

        <h2 id="runner">${catalog["docs.runner_h2"]}</h2>
        <p>
          ${catalog["docs.runner_body"]}
        </p>
        <pre><code>uptime &amp;&amp; df -h</code></pre>
        <p>${catalog["docs.runner_snippet"]}</p>

        <h2 id="usuarios">${catalog["docs.users_h2"]}</h2>
        <p>
          ${catalog["docs.users_body"]}
        </p>
        <ul>
          <li>${catalog["docs.users_rule_grant"]}</li>
          <li>${catalog["docs.users_rule_timed"]}</li>
          <li>${catalog["docs.users_rule_revoke"]}</li>
        </ul>
        <div class="note">
          ${catalog["docs.users_note"]}
        </div>

        <h2 id="agendamentos">${catalog["docs.schedules_h2"]}</h2>
        <p>
          ${catalog["docs.schedules_body"]}
        </p>
        <div class="note">
          ${catalog["docs.schedules_note"]}
        </div>

        <h2 id="chaves">${catalog["docs.keys_h2"]}</h2>
        <p>
          ${catalog["docs.keys_body"]}
        </p>
        <ul>
          <li>${catalog["docs.keys_rule_generate"]}</li>
          <li>${catalog["docs.keys_rule_copy"]}</li>
          <li>${catalog["docs.keys_rule_test"]}</li>
          <li>${catalog["docs.keys_rule_install"]}</li>
          <li>${catalog["docs.keys_rule_delete"]}</li>
        </ul>

        <h2 id="snippets">${catalog["docs.snippets_h2"]}</h2>
        <p>
          ${catalog["docs.snippets_body"]}
        </p>

        <h2 id="arquivos">${catalog["docs.files_h2"]}</h2>
        <p>
          ${body}
        </p>

        <h2 id="seguranca">${catalog["docs.security_h2"]}</h2>
        <ul>
          <li>${catalog["docs.security_rule_secrets"]}</li>
          <li>${catalog["docs.security_rule_hostkey"]}</li>
          <li>${catalog["docs.security_rule_stdin"]}</li>
          <li>${catalog["docs.security_rule_audit"]}</li>
          <li>${catalog["docs.security_rule_db"]}</li>
        </ul>

        <h2 id="fonte">${catalog["docs.source_h2"]}</h2>
        <pre><code>${sourceInstallCommands}</code></pre>
        <p>
          ${catalog["docs.source_body"]}
        </p>
      </article>
    </main>

    <footer>
      SaSHimi © 2026 Hengueier · <a href="https://github.com/hengueier/sashimi/blob/master/LICENSE">MIT</a> ·
      <a href="${homeHref}">${catalog["docs.footer_home"]}</a> ·
      <a href="https://github.com/sponsors/hengueier">${catalog["docs.footer_support"]}</a>
    </footer>
  </body>
</html>
`;
}

async function writePage(file, content) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, content);
}

for (const locale of locales) {
  const catalog = await loadCatalog(locale.code);
  if (locale.code === defaultLocale) {
    await writePage(path.join(siteDir, "index.html"), homePage(locale.code, catalog));
    await writePage(path.join(siteDir, "docs/index.html"), docsPage(locale.code, catalog));
  } else {
    await writePage(path.join(siteDir, locale.code, "index.html"), homePage(locale.code, catalog));
    await writePage(
      path.join(siteDir, locale.code, "docs/index.html"),
      docsPage(locale.code, catalog),
    );
  }
}

console.log(`Generated ${locales.length} localized home pages and docs pages`);
