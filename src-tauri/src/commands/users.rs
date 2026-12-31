use sashimi_core::{
    capabilities::SudoCapability,
    system_users::{self, SystemUser},
};
use serde::Serialize;
use tauri::{AppHandle, State};

use super::{
    capabilities, credentials::optional_sudo_password, remote, sudo::ensure_success, CommandError,
};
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
    capabilities::require_permanent_admin(&app, state.inner(), &host).await?;
    let caps = capabilities::ensure_capabilities(&app, state.inner(), &host).await?;

    let base = remote::run(
        &app,
        &host,
        "getent passwd; echo '@@GROUP'; getent group",
        None,
    )
    .await?;
    ensure_success(base.clone())?;
    let (passwd, group) = base
        .stdout
        .split_once("@@GROUP")
        .unwrap_or((&base.stdout, ""));
    let mut users = system_users::parse_users(passwd, group);

    if caps.sudo == SudoCapability::None {
        return Ok(SystemUsersReport {
            users,
            sudo_status_error: Some("este usuário não tem privilégio sudo neste host".to_string()),
        });
    }

    let command_n = format!(
        "sudo -n -p '' bash -c {}",
        remote::shell_single_quote(SUDO_STATUS_SCRIPT)
    );
    let output_n = remote::run(&app, &host, &command_n, None).await?;
    if output_n.exit_code == Some(0) {
        system_users::apply_sudo_status(&mut users, &output_n.stdout);
        return Ok(SystemUsersReport {
            users,
            sudo_status_error: None,
        });
    }

    let sudo_status_error = match optional_sudo_password(&host.id)? {
        Some(sashimi_core::sudo::SudoAuth::Password(ref pw)) => {
            let command_s = format!(
                "sudo -S -p '' bash -c {}",
                remote::shell_single_quote(SUDO_STATUS_SCRIPT)
            );
            let stdin = remote::sudo_stdin(pw.as_str());
            match remote::run(&app, &host, &command_s, Some(stdin.as_slice())).await {
                Ok(output_s) => match ensure_success(output_s.clone()) {
                    Ok(()) => {
                        system_users::apply_sudo_status(&mut users, &output_s.stdout);
                        None
                    }
                    Err(err) => Some(err.message),
                },
                Err(err) => Some(err.message),
            }
        }
        _ => Some("senha de sudo não configurada neste host".to_string()),
    };

    Ok(SystemUsersReport {
        users,
        sudo_status_error,
    })
}
