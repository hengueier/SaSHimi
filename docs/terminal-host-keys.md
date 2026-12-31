# Terminal SSH e verificação de host key

Na primeira versão com capacidades por host, o terminal SSH (`terminal_spawn` com
`type = "ssh"`) fica **bloqueado para usuários sem privilégio sudo naquele host**. O
terminal local continua disponível para todos.

## Motivo

O cliente SSH usado pelo restante do app (`crates/core/src/ssh.rs`) verifica a host key
via trust-on-first-use: a primeira impressão é registrada em `host_key_fingerprint` e
qualquer divergência bloqueia a conexão. O terminal interativo, porém, delega ao binário
sistema `ssh` com `StrictHostKeyChecking=accept-new` e `UserKnownHostsFile=/dev/null`
(`src-tauri/src/commands/terminal.rs`), ignorando essa verificação. Enquanto isso não for
corrigido, liberar o terminal para contas sem sudo abriria uma exceção à regra de
segurança do projeto para o público que passou a usar o app sem privilégios de
administração.

## Follow-up

1. Gerar um arquivo `known_hosts` próprio do app no diretório de dados da aplicação,
   contendo as impressões já validadas pelo TOFU do cliente russh.
2. Substituir os argumentos do `ssh` por `UserKnownHostsFile=<arquivo do app>` e
   `StrictHostKeyChecking=yes`.
3. Remover a exigência de sudo em `terminal_spawn` e o filtro de hosts elegíveis em
   `src/features/terminals/TerminalsPage.tsx`, mantendo a verificação de host key para
   todos os usuários.
