use sashimi_core::system_users::{self, SystemUser};
use serde::Serialize;
use tauri::{AppHandle, State};

use super::{credentials::optional_sudo_password, remote, CommandError};
use crate::AppState;

#[derive(Debug, Serialize)]
pub struct SystemUsersReport {
    pub users: Vec<SystemUser>,
    pub sudo_status_error: Option<String>,
}

const SUDO_STATUS_SCRIPT: &str = r###"for u in $(getent passwd | awk -F: '$3 >= 1000 && $7 !~ /(nologin|false)$/ {print $1}'); do
  echo "## $u"
  sudo -l -U "$u" 2>&1 || true
done"###;

#[tauri::command]
pub async fn list_system_users(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<SystemUsersReport, CommandError> {
    let host = state.inventory.get_host(&id)?;

    let base = remote::run(
        &app,
        &host,
        "getent passwd; echo '@@GROUP'; getent group",
        None,
    )
    .await?;
    let (passwd, group) = base
        .stdout
        .split_once("@@GROUP")
        .unwrap_or((&base.stdout, ""));
    let mut users = system_users::parse_users(passwd, group);

    let mut sudo_status_error = None;

    // First try sudo -n (NOPASSWD). On hosts with passwordless sudo this succeeds immediately.
    let command_n = format!(
        "sudo -n -p '' bash -c {}",
        remote::shell_single_quote(SUDO_STATUS_SCRIPT)
    );
    match remote::run(&app, &host, &command_n, None).await {
        Ok(output_n) => {
            system_users::apply_sudo_status(&mut users, &output_n.stdout);
        }
        Err(err_n) => {
            // sudo -n failed: either no passwordless sudo, or a password is required.
            // Fall back to sudo -S only if a keyring password is configured.
            let auth_result = optional_sudo_password(&host.id);
            match auth_result {
                Ok(Some(sashimi_core::sudo::SudoAuth::NonInteractive)) => {
                    // Host has NOPASSWD sudo via keyring; sudo -n should succeed.
                    // If we reach here, sudo -n previously failed unexpectedly;
                    // carry the original error rather than panicking.
                    sudo_status_error = Some(err_n.message);
                }
                Ok(Some(sashimi_core::sudo::SudoAuth::Password(ref pw))) => {
                    let command_s = format!(
                        "sudo -S -p '' bash -c {}",
                        remote::shell_single_quote(SUDO_STATUS_SCRIPT)
                    );
                    let stdin = remote::sudo_stdin(pw.as_str());
                    match remote::run(&app, &host, &command_s, Some(stdin.as_slice())).await {
                        Ok(output_s) => {
                            system_users::apply_sudo_status(&mut users, &output_s.stdout);
                        }
                        Err(err_s) => {
                            sudo_status_error = Some(err_s.message);
                        }
                    }
                }
                Ok(None) => {
                    // No keyring password either — carry the real sudo error.
                    sudo_status_error = Some(err_n.message);
                }
                Err(_err_kr) => {
                    // Keyring error — carry the real sudo error.
                    sudo_status_error = Some(err_n.message);
                }
            }
        }
    }

    Ok(SystemUsersReport {
        users,
        sudo_status_error,
    })
}
