use sashimi_core::{inventory::Host, system_users};
use serde::Serialize;
use tauri::{AppHandle, State};

use super::{
    capabilities,
    credentials::optional_sudo_password,
    remote::{self, RemoteOutput},
    CommandError,
};
use crate::AppState;

// Constants on it's own files ?
const MAX_MINUTES: u32 = 43_200;
const GPASSWD: &str = "/usr/bin/gpasswd";

#[derive(Debug, Clone, Serialize)]
pub struct TimedSudoGrant {
    pub username: String,
    pub active: bool,
    pub remaining_seconds: i64,
    pub expires_at: Option<String>,
}

#[tauri::command]
pub async fn set_user_sudo(
    app: AppHandle,
    state: State<'_, AppState>,
    host_id: String,
    username: String,
    enabled: bool,
) -> Result<(), CommandError> {
    require_valid_username(&username)?;
    let host = state.inventory.get_host(&host_id)?;
    capabilities::require_permanent_admin(&app, state.inner(), &host).await?;

    run_sudo_script(&app, &host, &set_sudo_script(&username, enabled)).await?;

    let action = if enabled { "grant-sudo" } else { "revoke-sudo" };
    state.inventory.record_audit_event(
        action,
        &format!("{username}@{}", host.hostname),
        Some(&format!("host={}", host.label)),
    )?;

    Ok(())
}

#[tauri::command]
pub async fn grant_timed_sudo(
    app: AppHandle,
    state: State<'_, AppState>,
    host_id: String,
    username: String,
    minutes: u32,
) -> Result<(), CommandError> {
    require_valid_username(&username)?;
    if minutes == 0 || minutes > MAX_MINUTES {
        // TODO: Hardcoded em portugues ? E em outras linguagens no sistema ?
        return Err(CommandError::new(format!(
            "duração deve ser entre 1 e {MAX_MINUTES} minutos"
        )));
    }
    let host = state.inventory.get_host(&host_id)?;
    capabilities::require_permanent_admin(&app, state.inner(), &host).await?;

    run_sudo_script(&app, &host, &grant_timed_script(&username, minutes)).await?;

    state.inventory.record_audit_event(
        "grant-timed-sudo",
        &format!("{username}@{}", host.hostname),
        Some(&format!("host={} minutes={minutes}", host.label)),
    )?;

    Ok(())
}

#[tauri::command]
pub async fn cancel_timed_sudo(
    app: AppHandle,
    state: State<'_, AppState>,
    host_id: String,
    username: String,
) -> Result<(), CommandError> {
    require_valid_username(&username)?;
    let host = state.inventory.get_host(&host_id)?;
    capabilities::require_permanent_admin(&app, state.inner(), &host).await?;

    run_sudo_script(&app, &host, &cancel_timed_script(&username)).await?;

    state.inventory.record_audit_event(
        "revoke-timed-sudo",
        &format!("{username}@{}", host.hostname),
        Some(&format!("host={}", host.label)),
    )?;

    Ok(())
}

#[tauri::command]
pub async fn list_timed_sudo(
    app: AppHandle,
    state: State<'_, AppState>,
    host_id: String,
) -> Result<Vec<TimedSudoGrant>, CommandError> {
    let host = state.inventory.get_host(&host_id)?;
    capabilities::require_permanent_admin(&app, state.inner(), &host).await?;
    let output = remote::run(&app, &host, LIST_TIMED_SCRIPT, None).await?;
    ensure_success(output.clone())?;
    Ok(parse_timed_grants(&output.stdout))
}

fn require_valid_username(username: &str) -> Result<(), CommandError> {
    if system_users::is_valid_username(username) {
        Ok(())
    } else {
        Err(CommandError::new("nome de usuário inválido"))
    }
}

pub(crate) async fn run_sudo_script_output(
    app: &AppHandle,
    host: &Host,
    script: &str,
) -> Result<RemoteOutput, CommandError> {
    let command = format!("bash -c {}", remote::shell_single_quote(script));
    run_sudo(app, host, &command).await
}

pub(crate) async fn run_sudo_script(
    app: &AppHandle,
    host: &Host,
    script: &str,
) -> Result<(), CommandError> {
    let output = run_sudo_script_output(app, host, script).await?;
    ensure_success(output)
}

pub(crate) fn ensure_success(output: RemoteOutput) -> Result<(), CommandError> {
    if output.exit_code != Some(0) {
        let detail = if output.stderr.trim().is_empty() {
            output.stdout
        } else {
            output.stderr
        };
        return Err(CommandError::new(format!(
            "operação falhou: {}",
            detail.trim()
        )));
    }
    Ok(())
}

pub(crate) async fn run_sudo(
    app: &AppHandle,
    host: &Host,
    command: &str,
) -> Result<RemoteOutput, CommandError> {
    let auth_option = optional_sudo_password(&host.id)
        .map_err(|err| CommandError::new(format!("falha ao ler senha de sudo: {}", err.message)))?;
    let (full_command, stdin) = match auth_option {
        Some(sashimi_core::sudo::SudoAuth::Password(ref pw)) => {
            let cmd = sashimi_core::sudo::sudo_command(
                &sashimi_core::sudo::SudoAuth::Password(pw.clone()),
                command,
            );
            (cmd, remote::sudo_stdin(pw.as_str()))
        }
        Some(sashimi_core::sudo::SudoAuth::NonInteractive) => {
            let cmd = sashimi_core::sudo::sudo_command(
                &sashimi_core::sudo::SudoAuth::NonInteractive,
                command,
            );
            (cmd, remote::sudo_stdin(""))
        }
        None => {
            let cmd = sashimi_core::sudo::sudo_command(
                &sashimi_core::sudo::SudoAuth::NonInteractive,
                command,
            );
            (cmd, remote::sudo_stdin(""))
        }
    };
    let output = remote::run(app, host, &full_command, Some(stdin.as_slice())).await?;
    if output.exit_code != Some(0) {
        let lower = output.stderr.to_lowercase();
        if auth_option.is_none() && lower.contains("a password is required") {
            return Err(CommandError::new(
                "senha de sudo não configurada para este host",
            ));
        }
        if lower.contains("not in the sudoers file")
            || lower.contains("incorrect password attempts")
        {
            capabilities::invalidate_capabilities(app, &host.id);
        }
    }
    Ok(output)
}

fn set_sudo_script(user: &str, enabled: bool) -> String {
    let flag = if enabled { "-a" } else { "-d" };
    let ignore_failure = if enabled { "" } else { " || true" };
    format!(
        r#"user='{user}'
unit="sashimi-sudo-revoke-$user.timer"
if [ -f "/etc/systemd/system/$unit" ]; then
  systemctl disable --now "$unit" || true
  rm -f "/etc/systemd/system/$unit" "/etc/systemd/system/sashimi-sudo-revoke-$user.service"
  systemctl daemon-reload
fi
gpasswd {flag} "$user" sudo{ignore_failure}
"#
    )
}

fn grant_timed_script(user: &str, minutes: u32) -> String {
    format!(
        r#"set -e
user='{user}'
minutes={minutes}
service="/etc/systemd/system/sashimi-sudo-revoke-$user.service"
timer="/etc/systemd/system/sashimi-sudo-revoke-$user.timer"
expiry=$(date -d "+$minutes minutes" '+%Y-%m-%d %H:%M:%S')
cat > "$service" <<EOF
[Unit]
Description=SaSHimi: revogar sudo temporario de $user

[Service]
Type=oneshot
ExecStart={GPASSWD} -d $user sudo
EOF
cat > "$timer" <<EOF
[Unit]
Description=SaSHimi: expiracao do sudo de $user

[Timer]
OnCalendar=$expiry
Persistent=true
Unit=sashimi-sudo-revoke-$user.service

[Install]
WantedBy=timers.target
EOF
gpasswd -a "$user" sudo
systemctl daemon-reload
systemctl enable "sashimi-sudo-revoke-$user.timer"
systemctl restart "sashimi-sudo-revoke-$user.timer"
"#
    )
}

fn cancel_timed_script(user: &str) -> String {
    format!(
        r#"user='{user}'
unit="sashimi-sudo-revoke-$user.timer"
if [ -f "/etc/systemd/system/$unit" ]; then
  systemctl disable --now "$unit" || true
  rm -f "/etc/systemd/system/$unit" "/etc/systemd/system/sashimi-sudo-revoke-$user.service"
  systemctl daemon-reload
fi
gpasswd -d "$user" sudo || true
"#
    )
}

const LIST_TIMED_SCRIPT: &str = r###"
shopt -s nullglob
for timer in /etc/systemd/system/sashimi-sudo-revoke-*.timer; do
  unit=$(basename "$timer")
  user=${unit#sashimi-sudo-revoke-}
  user=${user%.timer}
  active=$(systemctl is-active "$unit" 2>/dev/null || true)
  next=$(systemctl show "$unit" -p NextElapseUSecRealtime --value 2>/dev/null || true)
  remaining=0
  if [ -n "$next" ]; then
    target=$(date -d "$next" +%s 2>/dev/null || echo 0)
    now=$(date +%s)
    remaining=$((target - now))
    if [ "$remaining" -lt 0 ]; then remaining=0; fi
  fi
  echo "## $user"
  echo "active=$active"
  echo "remaining=$remaining"
  echo "expires=$next"
done
"###;

fn parse_timed_grants(output: &str) -> Vec<TimedSudoGrant> {
    let mut grants = Vec::new();
    let mut current: Option<TimedSudoGrant> = None;

    for line in output.lines() {
        if let Some(name) = line.strip_prefix("## ") {
            if let Some(grant) = current.take() {
                grants.push(grant);
            }
            current = Some(TimedSudoGrant {
                username: name.trim().to_string(),
                active: false,
                remaining_seconds: 0,
                expires_at: None,
            });
        } else if let Some(grant) = current.as_mut() {
            if let Some(value) = line.strip_prefix("active=") {
                grant.active = value.trim() == "active";
            } else if let Some(value) = line.strip_prefix("remaining=") {
                grant.remaining_seconds = value.trim().parse().unwrap_or(0);
            } else if let Some(value) = line.strip_prefix("expires=") {
                let value = value.trim();
                if !value.is_empty() {
                    grant.expires_at = Some(value.to_string());
                }
            }
        }
    }

    if let Some(grant) = current {
        grants.push(grant);
    }
    grants
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_timed_grants() {
        let output = "## debian\nactive=active\nremaining=3600\nexpires=Wed 2026-12-23 18:00:00 -03\n## web\nactive=inactive\nremaining=0\nexpires=\n";

        let grants = parse_timed_grants(output);

        assert_eq!(grants.len(), 2);
        assert_eq!(grants[0].username, "debian");
        assert!(grants[0].active);
        assert_eq!(grants[0].remaining_seconds, 3600);
        assert_eq!(
            grants[0].expires_at.as_deref(),
            Some("Wed 2026-12-23 18:00:00 -03")
        );
        assert!(!grants[1].active);
        assert_eq!(grants[1].expires_at, None);
    }

    #[test]
    fn grant_script_uses_persistent_timer() {
        let script = grant_timed_script("debian", 60);

        assert!(script.contains("user='debian'"));
        assert!(script.contains("minutes=60"));
        assert!(script.contains("ExecStart=/usr/bin/gpasswd -d $user sudo"));
        assert!(script.contains("Persistent=true"));
        assert!(script.contains("gpasswd -a \"$user\" sudo"));
    }

    #[test]
    fn manual_toggle_cleans_up_timer() {
        let script = set_sudo_script("web", true);

        assert!(script.contains("sashimi-sudo-revoke-$user.timer"));
        assert!(script.contains("gpasswd -a \"$user\" sudo"));
    }
}
