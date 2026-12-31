# Práticas de código e economia de contexto

Guia para agentes sobre como escrever, editar e validar código com o menor consumo de
contexto possível. As regras normativas ficam em [agents.md](agents.md) e
[conventions.md](conventions.md); **não as duplique aqui nem as copie para comentários de
código**.

## Economia de contexto (antes de agir)

1. Leia o mínimo necessário: comece por `AGENTS.md`, `agents.md` e `conventions.md`;
   abra `README.md` e outros docs só quando a tarefa pedir.
2. Localize com `grep`/`glob` e leia trechos (`offset`/`limit`) em vez de arquivos inteiros.
   Nunca despeje catálogos `i18n`, `target/`, `node_modules/` nem artefatos gerados.
3. Para i18n, busque apenas a chave ou placeholder necessário, não o catálogo completo.
4. Faça uma leitura bem delimitada antes de editar e não releia o que já está no contexto.
5. Agrupe em paralelo buscas e leituras independentes.

## Boas práticas de código

- **Sem comentários no código** (inclusive doc comments, inline, scripts e configs). Se um
  bloco pede explicação, extraia uma função ou renomeie conceitos até ficar óbvio.
- **Mudança mínima e localizada**: toque só o necessário. Sem refatoração oportunista, sem
  reformatar arquivos alheios, sem remover código que não se entende.
- **Reutilize antes de criar**: primitivas em `src/ui/`, hooks em `src/features/`, IPC em
  `src/lib/ipc.ts`, tipos em `src/lib/types.ts`, regra de negócio em `crates/core/`. Comandos
  Tauri em `src-tauri/src/commands/` são wrappers finos.
- **Nomes declarativos e funções pequenas**: encapsule estado e detalhes; prefira clareza a
  abstração prematura.
- **Tipagem e erros**: `strict: true`, sem `any` implícito; em Rust, `Result` + `thiserror` e
  nenhum `unwrap`/`panic` fora de testes.
- **Segurança é pré-requisito**: segredos só no keyring, senha de sudo via stdin com
  `zeroize`, host key sempre verificada, `visudo -cf` antes de gravar sudoers. Detalhes em
  [agents.md](agents.md).
- **i18n desde o início**: todo texto visível via `t("chave")`; `pt-BR` é a fonte de verdade
  das chaves; valide com `npm run check:i18n`.
- **Testes proporcionais**: o menor teste que cubra a mudança, no próprio módulo
  (`#[cfg(test)] mod tests`), sem inflar a suíte.

## Economia de tokens ao editar e validar

- Use substituições cirúrgicas, não reescreva arquivos grandes; preserve indentação, finais
  de linha e o estilo ao redor.
- Escreva a solução completa de uma vez, evitando patches de tentativa e erro. Se um check
  falhar, leia o erro, corrija a causa raiz e rode apenas o check relevante.
- Valide uma vez ao final (build/test/fmt/clippy/i18n afetados pela alteração) em vez de
  repetir comandos a cada passo; nunca commite sem validar.
- Nas respostas, resuma mudanças, caminhos e resultado dos checks — não cole logs longos,
  diffs completos nem conteúdo de arquivos gerados.
- Se algo não foi lido ou executado, diga explicitamente em vez de presumir.
- Branch por tarefa, commits pequenos em Conventional Commits e merge `--no-ff` na `master`
  (ver [conventions.md](conventions.md)).

## Anti-padrões

- Duplicar regras de `docs/` em vários lugares ou transformar doc em comentário de código.
- Criar dependências, arquivos ou abstrações "para o futuro" sem uso concreto agora.
- Reescrever módulos inteiros para uma correção pontual.
- Rodar build completo repetidamente ou despejar saída verbosa no chat.
