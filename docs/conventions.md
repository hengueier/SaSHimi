# Convenções de código

## Estilo

- **Sem comentários no código** (Rust, TypeScript, Sass, scripts e configurações).
  Prefira encapsulamento e funções com nomes declarativos.
- Se precisar explicar um bloco, extraia uma função ou renomeie conceitos.

## Git

- **Nunca commitar direto na `master`.** Cada feature/fix/docs sai de um branch:
  - `feat/<nome>` para funcionalidades
  - `fix/<nome>` para correções
  - `docs/<nome>` para documentação
  - `chore/<nome>` para infraestrutura
- Ao final, `git merge --no-ff <branch>` na `master`.
- **Conventional Commits** (commitizen):
  - `feat: ...`, `fix: ...`, `docs: ...`, `refactor: ...`, `test: ...`, `chore: ...`
  - Escopo opcional entre parênteses: `feat(core): ...`, `feat(ui): ...`, `feat(tauri): ...`
  - Mensagem no imperativo, curta, em inglês.
  - Merge commits: `chore: merge <branch> into master`.

## Rust

- `rustfmt` e `clippy -D warnings` antes de commitar:
  `cargo fmt && cargo clippy --all-targets -- -D warnings`
- **Lógica de domínio em `crates/core`**, independente do Tauri, para ser testável sem
  ambiente gráfico. Comandos Tauri em `src-tauri/src/commands/` são wrappers finos.
- Erros de biblioteca com `thiserror` em `crates/core/src/error.rs`; sem `unwrap`/`panic`
  fora de testes.
- Nada de segredo em log, mensagem de erro, argv ou banco. Senhas só no keyring e via
  stdin quando necessário (`sudo -S`), com `zeroize` depois.
- Testes unitários no próprio módulo (`#[cfg(test)] mod tests`).

## TypeScript / React

- `strict: true`; sem `any` implícito.
- Componentes funcionais e hooks em `src/features/<feature>/`; primitivas reutilizáveis
  em `src/ui/`.
- Todo IPC passa por `src/lib/ipc.ts` (`invoke` tipado + fallback de demo no navegador).
- Tipos compartilhados com o backend em `src/lib/types.ts`, espelhando o serde do Rust
  (snake_case nos campos).
- Dados remotos via TanStack Query; estado local de UI com hooks do React.
- Sem Tailwind. Estilo por **Sass Modules** (`*.module.scss`).
- Textos de UI sempre via `useTranslation()` / `t("chave")`; nenhum texto visível
  hardcoded em componentes. Datas, números e tamanhos usam `Intl` com o locale ativo.
- O locale ativo vem de `src/i18n/locales.ts`, é persistido em `sashimi:locale` e
  aplica `lang`/`dir` no elemento raiz. Idiomas RTL usam propriedades lógicas.

## i18n

- 34 idiomas em `src/i18n/locales.json`, com catálogos em `src/i18n/catalogs/<locale>.json`.
- `pt-BR` é o locale padrão e a fonte de verdade das chaves; `en` é mantido manualmente
  e os demais catálogos devem ter exatamente as mesmas chaves e placeholders `{{...}}`.
- Rode `npm run check:i18n` antes de commitar. O `npm run build` já executa a checagem.
- O site e os docs localizados ficam em `site/<locale>/` e são gerados por
  `npm run site:build` a partir de `scripts/site-i18n/<locale>.json`. As URLs raiz
  (`/` e `/docs/`) continuam sendo o `pt-BR`, e o caminho `/apt/` não muda.
- O nome da marca é sempre **SaSHimi**; o pacote Debian continua `sashimi`.

## Sass

- Tokens globais como CSS custom properties em `src/styles/global.scss`
  (`--sashimi-bg`, `--sashimi-text`, `--sashimi-accent`, espaçamento, raios...).
- Cada componente tem seu `*.module.scss` ao lado do `.tsx`.
- Classes locais em camelCase; variantes como classes separadas (`primary`, `sm`).
- Nada de seletor global de elemento fora do reset em `global.scss`.

## Documentação

- `/docs` versionado: convenções, instruções para agentes, arquitetura.
- Planos e notas de sessão são locais (`.opencode/`, `docs/local/`), nunca versionados.
