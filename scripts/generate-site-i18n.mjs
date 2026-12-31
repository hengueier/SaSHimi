import fs from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const siteDir = path.join(root, "site");
const catalogDir = path.join(root, "scripts/site-i18n");
const siteUrl = "https://hengueier.github.io/sashimi";
const defaultLocale = "pt-BR";
const devUrl = "https://heflerdev.github.io";
const contactEmail = "heflerdev@gmail.com";
const licenseText = "PolyForm Noncommercial 1.0.0";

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

const techItems = [
  ["Rust + russh", "site.tech_rust"],
  ["Tauri 2 + WebKitGTK", "site.tech_tauri"],
  ["React + TypeScript", "site.tech_react"],
  ["SQLite + keyring", "site.tech_sqlite"],
  ["systemd", "site.tech_systemd"],
];

const showcaseItems = [
  ["app-inventory.svg", "feature_inventory"],
  ["app-runner.svg", "feature_batch"],
  ["app-keys.svg", "feature_keys"],
  ["app-files.svg", "feature_files"],
];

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
          <select aria-label="${attribute(catalog["site.language"])}" onchange="try{localStorage.setItem('sashimi:site-locale',this.value)}catch(e){};location.href=this.value">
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

function codeBlock(code, catalog, label) {
  const copy = attribute(catalog["site.copy"]);
  const copied = attribute(catalog["site.copied"]);
  const headLabel = label ? `<span class="code-head-label">${attribute(label)}</span>` : "";
  return `<div class="code-block">
          <div class="code-head">
            ${headLabel}
            <button type="button" class="copy-button" data-copy="${copy}" data-copied="${copied}">
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="5" y="5" width="9" height="9" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M10 5V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v5a2 2 0 0 0 2 2h1" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>
              <span aria-live="polite">${copy}</span>
            </button>
          </div>
          <pre><code>${code}</code></pre>
        </div>`;
}

function localeMap(locale, page) {
  const current = localePath(locale, page, locale, page);
  const map = {};
  for (const item of locales) {
    const target = localePath(item.code, page, locale, page);
    map[item.code.toLowerCase()] = target === current ? "" : target;
  }
  const aliases = {
    pt: "pt-BR",
    "zh-hans": "zh-CN",
    "zh-hant": "zh-TW",
    zh: "zh-CN",
    es: "es-ES",
  };
  for (const [alias, targetLocale] of Object.entries(aliases)) {
    const target = localePath(targetLocale, page, locale, page);
    map[alias] = target === current ? "" : target;
  }
  return JSON.stringify(map).replaceAll("<", "\\u003c");
}

function siteScript(page) {
  return `<script>
(function(){
  try{if(localStorage.getItem('sashimi:site-locale'))return;}catch(e){}
  var map=JSON.parse(document.getElementById('locale-map').textContent);
  var raw=(navigator.languages&&navigator.languages.length?Array.from(navigator.languages):[navigator.language||'']);
  for(var i=0;i<raw.length;i++){
    var lang=String(raw[i]).toLowerCase().replace(/_/g,'-');
    var candidates=[lang,lang.split('-')[0]];
    for(var j=0;j<candidates.length;j++){
      if(Object.prototype.hasOwnProperty.call(map,candidates[j])){
        if(map[candidates[j]])location.replace(map[candidates[j]]);
        return;
      }
    }
  }
})();
(function(){
  var buttons=document.querySelectorAll('.copy-button');
  buttons.forEach(function(button){
    button.addEventListener('click',function(){
      var block=button.closest('.code-block');
      var code=block?block.querySelector('code'):null;
      if(!code)return;
      var text=code.textContent;
      function done(){
        button.classList.add('copied');
        button.querySelector('span').textContent=button.dataset.copied;
        setTimeout(function(){
          button.classList.remove('copied');
          button.querySelector('span').textContent=button.dataset.copy;
        },1800);
      }
      if(navigator.clipboard&&navigator.clipboard.writeText){
        navigator.clipboard.writeText(text).then(done).catch(function(){fallbackCopy(text,done);});
      }else{
        fallbackCopy(text,done);
      }
    });
  });
  function fallbackCopy(text,done){
    var area=document.createElement('textarea');
    area.value=text;
    area.setAttribute('readonly','');
    area.style.position='fixed';
    area.style.opacity='0';
    document.body.appendChild(area);
    area.select();
    try{document.execCommand('copy');done();}catch(e){}
    document.body.removeChild(area);
  }
})();
${page === "home" ? contactScript() : ""}
</script>`;
}

function contactScript() {
  return `(function(){
  var form=document.getElementById('contact-form');
  if(!form)return;
  form.addEventListener('submit',function(event){
    event.preventDefault();
    var data=new FormData(form);
    var name=String(data.get('name')||'').trim();
    var email=String(data.get('email')||'').trim();
    var subject=String(data.get('subject')||'').trim();
    var message=String(data.get('message')||'').trim();
    if(!name||!email||!message)return;
    var body='Nome: '+name+'\\nE-mail: '+email+'\\n\\n'+message;
    window.location.href='mailto:${contactEmail}?subject='+encodeURIComponent(subject||'SaSHimi')+'&body='+encodeURIComponent(body);
  });
})();`;
}

function footerLinks(locale, catalog, homeHref) {
  return `      <span>SaSHimi © 2026 Hengueier</span>
      <span aria-hidden="true">·</span>
      <a href="https://github.com/hengueier/sashimi/blob/master/LICENSE">${licenseText}</a>
      <span aria-hidden="true">·</span>
      <a href="https://github.com/hengueier/sashimi">${catalog["site.nav_github"]}</a>
      <span aria-hidden="true">·</span>
      <a href="${homeHref}">${catalog["site.footer_docs"]}</a>
      <span aria-hidden="true">·</span>
      <a href="${devUrl}" target="_blank" rel="noopener">${catalog["site.footer_dev"]}</a>
      <span aria-hidden="true">·</span>
      <a href="${homeHref}#contato">${catalog["site.contact_h2"]}</a>`;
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

  const showcase = showcaseItems
    .map(([file, key]) => {
      const title = catalog[`site.${key}_title`];
      const body = catalog[`site.${key}_body`];
      return `          <figure class="showcase-item">
            <div class="showcase-frame">
              <img src="${prefix}assets/screenshots/${file}" alt="${attribute(title)} — ${attribute(body)}" loading="lazy" />
            </div>
            <figcaption>
              <strong>${title}</strong>
              <span>${body}</span>
            </figcaption>
          </figure>`;
    })
    .join("\n");

  const tech = techItems
    .map(
      ([title, key], index) => `          <article class="tech-card">
            <span class="tech-index">0${index + 1}</span>
            <h3>${title}</h3>
            <p>${catalog[key]}</p>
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
    <script type="application/json" id="locale-map">${localeMap(locale, "home")}</script>
${headLinks(locale, "home")}
  </head>
  <body>
    <header class="site-header">
      <div class="topbar">
        <a class="brand" href="./">
          <img src="${prefix}assets/sashimi-mark.svg" alt="" />
          SaSHimi
        </a>
        <nav>
          <a href="${docsHref}">${catalog["site.nav_docs"]}</a>
          <a href="https://github.com/hengueier/sashimi">${catalog["site.nav_github"]}</a>
          <a href="#contato">${catalog["site.contact_h2"]}</a>
          <a href="#apoie">${catalog["site.nav_support"]}</a>
          ${languageSwitcher(catalog, locale, "home")}
        </nav>
      </div>

      <section class="hero" id="inicio">
        <div class="hero-inner">
          <div class="hero-heading">
            <img class="hero-logo" src="${prefix}assets/sashimi-mark.svg" alt="${attribute(catalog["site.hero_logo_alt"])}" />
            <img class="hero-sushi" src="${prefix}assets/sushi/sushi-chef.svg" alt="" aria-hidden="true" />
          </div>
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
        </div>
        <a class="scroll-cue" href="#features">
          <span>${catalog["site.scroll_cue"]}</span>
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 2v11m0 0-4-4m4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </a>
      </section>
    </header>

    <main>
      <section id="features">
        <h2>${catalog["site.features_h2"]}</h2>
        <p class="section-lead">
          ${catalog["site.features_lead"]}
        </p>
        <div class="grid">
${cards}
        </div>
      </section>

      <section id="showcase" class="section-alt">
        <div class="section-heading">
          <div>
            <h2>${catalog["site.showcase_h2"]}</h2>
            <p class="section-lead">${catalog["site.showcase_lead"]}</p>
          </div>
          <img class="section-sushi" src="${prefix}assets/sushi/sushi-happy.svg" alt="" aria-hidden="true" />
        </div>
        <div class="showcase-grid">
${showcase}
        </div>
      </section>

      <section id="tecnologia">
        <h2>${catalog["site.tech_h2"]}</h2>
        <p class="section-lead">${catalog["site.tech_lead"]}</p>
        <div class="tech-grid">
${tech}
        </div>
        <div class="note tech-note">
          <img src="${prefix}assets/sushi/sushi-wink.svg" alt="" aria-hidden="true" />
          <p>${catalog["site.tech_note"]}</p>
        </div>
      </section>

      <section id="instalacao" class="section-alt">
        <h2>${catalog["site.install_h2"]}</h2>
        <p class="section-lead">
          ${catalog["site.install_lead"]}
        </p>
        <div class="card install-card">
          <h3>${catalog["site.install_apt_title"]}</h3>
          ${codeBlock(aptCommands, catalog, "APT")}
          <p class="muted install-note">
            ${catalog["site.install_apt_note"]}
          </p>
        </div>
        <div class="install-grid">
          <div class="card">
            <h3>${catalog["site.install_deb_title"]}</h3>
            ${codeBlock(debCommands, catalog, ".deb")}
          </div>
          <div class="card">
            <h3>${catalog["site.install_appimage_title"]}</h3>
            ${codeBlock(appImageCommands, catalog, "AppImage")}
          </div>
        </div>
        <div class="distro-callout">
          <img src="${prefix}assets/sushi/sushi-party.svg" alt="" aria-hidden="true" />
          <div>
            <h3>${catalog["site.install_distro_title"]}</h3>
            <p>${catalog["site.install_distro_body"]}</p>
          </div>
        </div>
        <p class="muted">
          ${catalog["site.install_releases"]}
        </p>
      </section>

      <section id="contato">
        <div class="contact-intro">
          <img class="contact-sushi" src="${prefix}assets/sushi/sushi-happy.svg" alt="" aria-hidden="true" />
          <div>
            <h2>${catalog["site.contact_h2"]}</h2>
            <p class="section-lead">${catalog["site.contact_lead"]}</p>
          </div>
        </div>
        <form id="contact-form" class="contact-form">
          <div class="form-row">
            <label>
              <span>${catalog["site.contact_name"]}</span>
              <input type="text" name="name" required autocomplete="name" />
            </label>
            <label>
              <span>${catalog["site.contact_email"]}</span>
              <input type="email" name="email" required autocomplete="email" />
            </label>
          </div>
          <label>
            <span>${catalog["site.contact_subject"]}</span>
            <input type="text" name="subject" placeholder="SaSHimi" />
          </label>
          <label>
            <span>${catalog["site.contact_message"]}</span>
            <textarea name="message" rows="5" required></textarea>
          </label>
          <div class="form-actions">
            <button type="submit" class="button primary">${catalog["site.contact_submit"]}</button>
            <a href="mailto:${contactEmail}">${contactEmail}</a>
          </div>
          <p class="muted">${catalog["site.contact_privacy"]}</p>
        </form>
      </section>

      <section class="support" id="apoie">
        <img class="support-sushi" src="${prefix}assets/sushi/sushi-party.svg" alt="" aria-hidden="true" />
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
          <a class="button" href="${devUrl}" target="_blank" rel="noopener">
            ${catalog["site.footer_dev"]}
          </a>
        </div>
      </section>
    </main>

    <footer>
      <div class="footer-links">
${footerLinks(locale, catalog, docsHref)}
      </div>
    </footer>
    ${siteScript("home")}
  </body>
</html>
`;
}

function docsPage(locale, catalog) {
  const current = locales.find((item) => item.code === locale);
  const prefix = assetPrefix(locale, "docs");
  const homeHref = rootPath("home", locale, "docs");
  const body = catalog["docs.files_body"];
  const tip = `<strong>${catalog["docs.tip_label"]}:</strong> `;

  return `<!doctype html>
<html lang="${locale}" dir="${current.dir}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${catalog["docs.title"]}</title>
    <meta name="description" content="${attribute(catalog["docs.description"])}" />
    <link rel="icon" type="image/svg+xml" href="${prefix}assets/sashimi-mark.svg" />
    <link rel="stylesheet" href="${prefix}assets/style.css" />
    <script type="application/json" id="locale-map">${localeMap(locale, "docs")}</script>
${headLinks(locale, "docs")}
  </head>
  <body>
    <header class="topbar docs-topbar">
      <a class="brand" href="${homeHref}">
        <img src="${prefix}assets/sashimi-mark.svg" alt="" />
        SaSHimi
      </a>
      <nav>
        <a href="${homeHref}">${catalog["site.nav_home"]}</a>
        <a href="https://github.com/hengueier/sashimi">${catalog["site.nav_github"]}</a>
        <a href="${homeHref}#contato">${catalog["site.contact_h2"]}</a>
        <a href="https://github.com/sponsors/hengueier" target="_blank" rel="noopener">${catalog["site.nav_support"]}</a>
        ${languageSwitcher(catalog, locale, "docs")}
      </nav>
    </header>

    <main class="docs-layout">
      <nav class="docs-nav" aria-label="${attribute(catalog["docs.nav_label"])}">
        <strong>${catalog["docs.nav_title"]}</strong>
        <a href="#boas-vindas">${catalog["docs.welcome_title"]}</a>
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
        <div class="welcome-card" id="boas-vindas">
          <img src="${prefix}assets/sushi/sushi-happy.svg" alt="" aria-hidden="true" />
          <div>
            <h1>${catalog["docs.welcome_title"]}</h1>
            <p>${catalog["docs.welcome_body"]}</p>
          </div>
        </div>
        <p>
          ${catalog["docs.intro"]}
        </p>

        <div class="quickstart">
          <h2>${catalog["docs.quickstart_title"]}</h2>
          <ol>
            <li>${catalog["docs.quickstart_step1"]}</li>
            <li>${catalog["docs.quickstart_step2"]}</li>
            <li>${catalog["docs.quickstart_step3"]}</li>
          </ol>
        </div>

        <h2 id="instalacao">${catalog["docs.install_h2"]}</h2>
        <h3>${catalog["docs.install_apt_h3"]}</h3>
        <p>
          ${catalog["docs.install_apt_intro"]}
        </p>
        ${codeBlock(aptUpgradeCommands, catalog, "APT")}
        <p>
          ${catalog["docs.install_apt_note"]}
        </p>

        <h3>${catalog["docs.install_direct_h3"]}</h3>
        <p>${catalog["docs.install_direct_intro"]}</p>
        ${codeBlock(`${debCommands}\n\n${appImageCommands}`, catalog, ".deb / AppImage")}
        <p>${catalog["docs.install_requirements"]}</p>

        <div class="note note-sushi">
          <img src="${prefix}assets/sushi/sushi-party.svg" alt="" aria-hidden="true" />
          <div>
            <strong>${catalog["site.install_distro_title"]}</strong>
            <p>${catalog["site.install_distro_body"]}</p>
          </div>
        </div>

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
        ${codeBlock("uptime &amp;&amp; df -h", catalog, "Exemplo")}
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
          ${tip}${catalog["docs.users_note"]}
        </div>

        <h2 id="agendamentos">${catalog["docs.schedules_h2"]}</h2>
        <p>
          ${catalog["docs.schedules_body"]}
        </p>
        <div class="note">
          ${tip}${catalog["docs.schedules_note"]}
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
        <div class="note note-sushi">
          <img src="${prefix}assets/sushi/sushi-wink.svg" alt="" aria-hidden="true" />
          <ul>
            <li>${catalog["docs.security_rule_secrets"]}</li>
            <li>${catalog["docs.security_rule_hostkey"]}</li>
            <li>${catalog["docs.security_rule_stdin"]}</li>
            <li>${catalog["docs.security_rule_audit"]}</li>
            <li>${catalog["docs.security_rule_db"]}</li>
          </ul>
        </div>

        <h2 id="fonte">${catalog["docs.source_h2"]}</h2>
        ${codeBlock(sourceInstallCommands, catalog, "Fonte")}
        <p>
          ${catalog["docs.source_body"]}
        </p>
      </article>
    </main>

    <footer>
      <div class="footer-links">
        <span>SaSHimi © 2026 Hengueier</span>
        <span aria-hidden="true">·</span>
        <a href="https://github.com/hengueier/sashimi/blob/master/LICENSE">${licenseText}</a>
        <span aria-hidden="true">·</span>
        <a href="${homeHref}">${catalog["docs.footer_home"]}</a>
        <span aria-hidden="true">·</span>
        <a href="${devUrl}" target="_blank" rel="noopener">${catalog["site.footer_dev"]}</a>
        <span aria-hidden="true">·</span>
        <a href="${homeHref}#contato">${catalog["site.contact_h2"]}</a>
      </div>
    </footer>
    ${siteScript("docs")}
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
