# Solicitações de permissão e `.sashimi-lockfile`

Usuários sem sudo podem solicitar permissões ao admin da máquina. O pedido é gravado em
`~/.sashimi-lockfile` assinado com HMAC-SHA256, usando uma chave por host/usuário guardada
no keyring do cliente. O arquivo contém `sig=<hex>` e `payload=<json>` com `user`,
`permission`, `duration_minutes`, `message`, `created_at`, `nonce` e `status`.

## Enrollment e verificação

1. O cliente publica `~/.sashimi-client.key` (modo `0600`) com a chave hexadecimal.
2. No primeiro scan privilegiado do admin, a chave é copiada para
   `/var/lib/sashimi/client-keys/<user>.key` (`root:root`, `0600`).
3. O scan varre `/home/*/.sashimi-lockfile`, lê a chave root-only e verifica o HMAC no
   backend antes de aceitar qualquer pedido. Nunca se confia em conteúdo não assinado.

## Tamper

Qualquer edição manual, troca de permissão/duração, injeção de campos de aprovação ou
exclusão do arquivo durante concessão ativa invalida a assinatura. No próximo scan do
admin (≤ 2 min, junto com o diagnóstico de status), o app revoga todas as permissões
daquele usuário (`gpasswd`, ACLs, snippets em `/etc/sudoers.d`, timers de revogação,
timestamps do sudo em `/run/sudo/ts/<user>`), remove o lockfile, registra auditoria
`tamper-revoke` e alerta o admin.

**Limitação do modelo de ameaça:** como o arquivo fica na home do próprio usuário, não é
possível impedir que ele leia ou edite o arquivo com permissões POSIX, nem impedir que
um usuário que tenha acesso à própria chave do keyring assine um novo pedido. A garantia
é de integridade contra adulteração manual e de que nenhuma concessão é executada sem
aprovação de um admin permanente ou pertença ao grupo `trust`.

## Aprovação, `trust` e sudo temporário

- Admins com sudo **permanente** recebem notificação e destaque da máquina no painel de
  status, e podem conceder por tempo (padrão 1h) ou negar. A resposta é gravada como
  recibo assinado no `.sashimi-lockfile` do solicitante.
- Usuários no grupo `trust` têm qualquer permissão do catálogo concedida
  automaticamente por 1 hora no scan, sem notificar o admin, com auditoria
  `auto-grant-trust`.
- Usuários com **sudo temporário** não executam o scan, não recebem notificações de
  aprovação e não têm acesso a nenhuma ação de concessão/revogação (UI e backend).

## Catálogo de permissões

`sudo`, `docker`, `nginx`, `adm`, `apt`, `backup`, `deploy`.

- `nginx` concede ACL (`setfacl`) em `sites-available`, `sites-enabled` e `conf.d`, mais
  regra sudoers validada com `visudo -cf` antes da instalação para `nginx -t` e
  `systemctl reload nginx`.
- Concessões temporárias usam unit `.service` + `.timer` persistente do systemd
  (`sashimi-revoke-<permissão>-<user>`), preservando a revogação após reboot.
