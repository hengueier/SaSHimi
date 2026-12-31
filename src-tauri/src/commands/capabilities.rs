use sashimi_core::{
    capabilities::{self, HostCapabilities, SudoCapability},
    inventory::Host,
};
use tauri::{AppHandle, Manager, State};

use super::{credentials::optional_sudo_password, remote, sudo::ensure_success, CommandError};
use crate::AppState;

const CAPABILITY_TTL_SECS: i64 = 600;

#[tauri::command]
pub async fn get_host_capabilities(
    state: State<'_, AppState>,
    host_id: String,
) -> Result<HostCapabilities, CommandError> {
    let _ = state.inventory.get_host(&host_id)?;
    Ok(state
        .inventory
        .get_capabilities(&host_id)?
        .unwrap_or_default())
}

#[tauri::command]
pub async fn refresh_host_capabilities(
    app: AppHandle,
    state: State<'_, AppState>,
    host_id: String,
) -> Result<HostCapabilities, CommandError> {
    let host = state.inventory.get_host(&host_id)?;
    let caps = probe_host(&app, &host).await?;
    state.inventory.save_capabilities(&host.id, &caps)?;
    Ok(caps)
}

pub(crate) fn now_secs() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_secs() as i64)
        .unwrap_or(0)
}

pub(crate) async fn ensure_capabilities(
    app: &AppHandle,
    state: &AppState,
    host: &Host,
) -> Result<HostCapabilities, CommandError> {
    if let Some(caps) = state.inventory.get_capabilities(&host.id)? {
        if caps.is_fresh(now_secs(), CAPABILITY_TTL_SECS) {
            return Ok(caps);
        }
    }
    let caps = probe_host(app, host).await?;
    state.inventory.save_capabilities(&host.id, &caps)?;
    Ok(caps)
}

pub(crate) async fn require_permanent_admin(
    app: &AppHandle,
    state: &AppState,
    host: &Host,
) -> Result<(), CommandError> {
    let caps = ensure_capabilities(app, state, host).await?;
    if caps.sudo.is_permanent_admin() {
        Ok(())
    } else if caps.sudo == SudoCapability::Temporary {
        Err(CommandError::new(
            "sudo temporário não pode conceder permissões",
        ))
    } else {
        Err(CommandError::new(
            "este usuário não tem privilégio sudo neste host",
        ))
    }
}

pub(crate) fn invalidate_capabilities(app: &AppHandle, host_id: &str) {
    let state = app.state::<AppState>();
    let _ = state.inventory.clear_capabilities(host_id);
}

async fn probe_host(app: &AppHandle, host: &Host) -> Result<HostCapabilities, CommandError> {
    let output = remote::run(app, host, capabilities::PROBE_SCRIPT, None).await?;
    ensure_success(output.clone())?;
    let probe = capabilities::parse_probe(&output.stdout);

    let sudo = if probe.sudo_nopasswd {
        SudoCapability::Nopasswd
    } else if probe.in_sudo_group {
        SudoCapability::Password
    } else if let Ok(Some(sashimi_core::sudo::SudoAuth::Password(ref pw))) =
        optional_sudo_password(&host.id)
    {
        let stdin = remote::sudo_stdin(pw.as_str());
        let list = remote::run(
            app,
            host,
            capabilities::SUDO_LIST_SCRIPT,
            Some(stdin.as_slice()),
        )
        .await?;
        if capabilities::parse_sudo_listing(&list.stdout, list.exit_code) {
            SudoCapability::Password
        } else {
            SudoCapability::None
        }
    } else {
        SudoCapability::None
    };

    let state = app.state::<AppState>();
    let sudo = if sudo.is_admin() {
        let has_local_temp = state
            .inventory
            .list_temporary_grants(&host.id, &host.username)
            .map(|grants| grants.iter().any(|grant| grant.permission == "sudo"))
            .unwrap_or(false);
        if has_local_temp
            || super::requests::own_temporary_receipt(app, host)
                .await
                .is_some()
        {
            SudoCapability::Temporary
        } else {
            sudo
        }
    } else {
        sudo
    };

    Ok(HostCapabilities {
        sudo,
        docker_cli: probe.docker_cli,
        docker_direct: probe.docker_direct,
        checked_at: now_secs(),
    })
}
