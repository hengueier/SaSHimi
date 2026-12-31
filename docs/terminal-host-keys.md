# Terminal SSH e verificação de host key

O terminal SSH (`terminal_spawn` com `type = "ssh"`) usa a mesma verificação de host
key do restante do app. Antes de abrir o terminal, `verify_host_key` conecta ao
host, compara a impressão registrada em `host_key_fingerprint` (primeira conexão
apenas registra via trust-on-first-use) e qualquer divergência bloqueia a abertura.

A chave pública observada é gravada em um arquivo `known_hosts` próprio do app no
diretório de dados da aplicação. O terminal é aberto com `UserKnownHostsFile` apontando
para esse arquivo e `StrictHostKeyChecking=yes`, então o binário `ssh` também bloqueia
divergência de host key.

O terminal não exige mais privilégio sudo no host; qualquer usuário pode abrir o
terminal SSH do host listado na página de terminais.
