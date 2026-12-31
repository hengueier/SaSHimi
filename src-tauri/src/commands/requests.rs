use base64::prelude::{Engine as _, BASE64_STANDARD};
use sashimi_core::{
    inventory::Host,
    permissions,
    requests::{self, LockfilePayload, PendingPermissionRequest, TemporaryGrant},
    system_users,
};
use serde::Serialize;
use tauri::{AppHandle, State};

use super::{
    capabilities,
    credentials::lockfile_key,
    remote,
    sudo::{ensure_success, run_sudo_script, run_sudo_script_output},
    CommandError,
};
use crate::AppState;

#[derive(Debug, Clone, Serialize)]
pub struct RequestsReport {
    pub pending: Vec<PendingPermissionRequest>,
    pub tampered: Vec<String>,
    pub auto_granted: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct RequestStatus {
    pub kind: String,
    pub permission: String,
    pub status: Option<String>,
    pub expires_at: Option<i64>,
    pub message: String,
}

pub(crate) fn now_secs() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_secs() as i64)
        .unwrap_or(0)
}

#[tauri::command]
pub async fn create_permission_request(
    app: AppHandle,
    state: State<'_, AppState>,
    host_id: String,
    permission: String,
    duration_minutes: u32,
    message: String,
) -> Result<(), CommandError> {
    if !permissions::is_valid_permission(&permission) {
        return Err(CommandError::new("permissão inválida"));
    }
    permissions::validate_duration(duration_minutes)?;
    let message = message.trim().to_string();
    if message.len() > 500 {
        return Err(CommandError::new("mensagem muito longa"));
    }
    let host = state.inventory.get_host(&host_id)?;
    let key = lockfile_key(&host_id)?;
    let payload = LockfilePayload {
        v: 1,
        user: host.username.clone(),
        kind: requests::REQUEST_KIND.into(),
        permission,
        duration_minutes: Some(duration_minutes),
        message,
        status: None,
        created_at: now_secs(),
        nonce: uuid::Uuid::new_v4().to_string(),
        expires_at: None,
    };
    let lockfile = requests::encode_lockfile(&payload, key.as_str())?;
    let key_b64 = BASE64_STANDARD.encode(key.as_bytes());
    let lock_b64 = BASE64_STANDARD.encode(lockfile.as_bytes());
    let command = format!(
        "umask 077; printf '%s' '{key_b64}' | base64 -d > ~/.sashimi-client.key; \
         printf '%s' '{lock_b64}' | base64 -d > ~/.sashimi-lockfile; \
         chmod 600 ~/.sashimi-client.key ~/.sashimi-lockfile"
    );
    let output = remote::run(&app, &host, &command, None).await?;
    ensure_success(output)
}

#[tauri::command]
pub async fn get_permission_request_status(
    app: AppHandle,
    state: State<'_, AppState>,
    host_id: String,
) -> Result<Option<RequestStatus>, CommandError> {
    let host = state.inventory.get_host(&host_id)?;
    let key = match lockfile_key(&host_id) {
        Ok(key) => key,
        Err(_) => return Ok(None),
    };
    let output = remote::run(
        &app,
        &host,
        "cat ~/.sashimi-lockfile 2>/dev/null || true",
        None,
    )
    .await?;
    ensure_success(output.clone())?;
    if output.stdout.trim().is_empty() {
        return Ok(None);
    }
    match requests::decode_and_verify(&output.stdout, key.as_str()) {
        Ok(lockfile) => Ok(Some(RequestStatus {
            kind: lockfile.payload.kind,
            permission: lockfile.payload.permission,
            status: lockfile.payload.status,
            expires_at: lockfile.payload.expires_at,
            message: lockfile.payload.message,
        })),
        Err(_) => Ok(Some(RequestStatus {
            kind: "invalid".into(),
            permission: String::new(),
            status: Some("tampered".into()),
            expires_at: None,
            message: String::new(),
        })),
    }
}

#[tauri::command]
pub async fn cancel_permission_request(
    app: AppHandle,
    state: State<'_, AppState>,
    host_id: String,
) -> Result<(), CommandError> {
    let host = state.inventory.get_host(&host_id)?;
    let output = remote::run(&app, &host, "rm -f ~/.sashimi-lockfile", None).await?;
    ensure_success(output)
}

#[tauri::command]
pub async fn list_permission_requests(
    state: State<'_, AppState>,
    host_id: String,
) -> Result<Vec<PendingPermissionRequest>, CommandError> {
    let _ = state.inventory.get_host(&host_id)?;
    Ok(state.inventory.list_permission_requests(&host_id)?)
}

#[tauri::command]
pub async fn check_permission_requests(
    app: AppHandle,
    state: State<'_, AppState>,
    host_id: String,
) -> Result<RequestsReport, CommandError> {
    let host = state.inventory.get_host(&host_id)?;
    run_scan(&app, &state, &host).await
}

#[tauri::command]
pub async fn respond_permission_request(
    app: AppHandle,
    state: State<'_, AppState>,
    host_id: String,
    username: String,
    permission: String,
    approved: bool,
    duration_minutes: Option<u32>,
) -> Result<(), CommandError> {
    if !system_users::is_valid_username(&username) {
        return Err(CommandError::new("nome de usuário inválido"));
    }
    if !permissions::is_valid_permission(&permission) {
        return Err(CommandError::new("permissão inválida"));
    }
    let host = state.inventory.get_host(&host_id)?;
    capabilities::require_permanent_admin(&app, state.inner(), &host).await?;

    let key = read_host_client_key(&app, &host, &username).await?;
    let now = now_secs();
    let (status, expires_at) = if approved {
        let minutes = duration_minutes.unwrap_or(permissions::DEFAULT_DURATION_MINUTES);
        permissions::validate_duration(minutes)?;
        let script = permissions::temporary_grant_script(&username, &permission, minutes)?;
        run_sudo_script(&app, &host, &script).await?;
        let until = now + (minutes as i64) * 60;
        state.inventory.save_temporary_grant(&TemporaryGrant {
            host_id: host_id.clone(),
            username: username.clone(),
            permission: permission.clone(),
            expires_at: until,
        })?;
        state.inventory.record_audit_event(
            "grant-permission",
            &format!("{username}:{permission}@{}", host.hostname),
            Some(&format!("host={} minutes={minutes}", host.label)),
        )?;
        (requests::STATUS_GRANTED.to_string(), Some(until))
    } else {
        state.inventory.record_audit_event(
            "deny-permission",
            &format!("{username}:{permission}@{}", host.hostname),
            Some(&format!("host={}", host.label)),
        )?;
        (requests::STATUS_DENIED.to_string(), None)
    };

    let receipt = LockfilePayload {
        v: 1,
        user: username.clone(),
        kind: requests::RECEIPT_KIND.into(),
        permission,
        duration_minutes: None,
        message: String::new(),
        status: Some(status),
        created_at: now,
        nonce: uuid::Uuid::new_v4().to_string(),
        expires_at,
    };
    let encoded = requests::encode_lockfile(&receipt, key.as_str())?;
    write_home_lockfile(&app, &host, &username, &encoded).await?;
    state
        .inventory
        .remove_permission_request(&host_id, &username)?;
    Ok(())
}

pub(crate) async fn own_temporary_receipt(app: &AppHandle, host: &Host) -> Option<i64> {
    let key = lockfile_key(&host.id).ok()?;
    let output = remote::run(
        app,
        host,
        "cat ~/.sashimi-lockfile 2>/dev/null || true",
        None,
    )
    .await
    .ok()?;
    let lockfile = requests::decode_and_verify(&output.stdout, key.as_str()).ok()?;
    if lockfile.payload.kind != requests::RECEIPT_KIND
        || lockfile.payload.permission != "sudo"
        || lockfile.payload.user != host.username
    {
        return None;
    }
    let granted = matches!(
        lockfile.payload.status.as_deref(),
        Some(requests::STATUS_GRANTED | requests::STATUS_AUTO_GRANTED)
    );
    let expires_at = lockfile.payload.expires_at?;
    if granted && expires_at > now_secs() {
        Some(expires_at)
    } else {
        None
    }
}

pub(crate) async fn run_scan(
    app: &AppHandle,
    state: &AppState,
    host: &Host,
) -> Result<RequestsReport, CommandError> {
    capabilities::require_permanent_admin(app, state, host).await?;
    let output = run_sudo_script_output(app, host, permissions::scan_script()).await?;
    ensure_success(output.clone())?;

    let mut report = RequestsReport {
        pending: Vec::new(),
        tampered: Vec::new(),
        auto_granted: Vec::new(),
    };

    for home in requests::parse_scan_report(&output.stdout) {
        if !system_users::is_valid_username(&home.user) {
            continue;
        }
        let Some(content) = home.lockfile.as_deref() else {
            if state
                .inventory
                .users_with_active_requests(&host.id)?
                .contains(&home.user)
            {
                revoke_tampered_user(app, state, host, &home.user, "").await?;
                report.tampered.push(home.user);
            }
            continue;
        };
        let verified = home
            .key
            .as_deref()
            .and_then(|key| requests::decode_and_verify(content, key).ok());

        let Some(lockfile) = verified else {
            revoke_tampered_user(app, state, host, &home.user, content).await?;
            report.tampered.push(home.user);
            continue;
        };

        if lockfile.payload.kind != requests::REQUEST_KIND || lockfile.payload.user != home.user {
            continue;
        }
        if !permissions::is_valid_permission(&lockfile.payload.permission) {
            revoke_tampered_user(app, state, host, &home.user, content).await?;
            report.tampered.push(home.user);
            continue;
        }

        let request = PendingPermissionRequest {
            host_id: host.id.clone(),
            username: home.user.clone(),
            permission: lockfile.payload.permission.clone(),
            duration_minutes: lockfile.payload.duration_minutes.unwrap_or(60),
            message: lockfile.payload.message.clone(),
            created_at: lockfile.payload.created_at,
        };

        if home.groups.iter().any(|group| group == "trust") {
            let minutes = permissions::DEFAULT_DURATION_MINUTES;
            let script =
                permissions::temporary_grant_script(&home.user, &request.permission, minutes)?;
            run_sudo_script(app, host, &script).await?;
            let expires_at = now_secs() + (minutes as i64) * 60;
            state.inventory.save_temporary_grant(&TemporaryGrant {
                host_id: host.id.clone(),
                username: home.user.clone(),
                permission: request.permission.clone(),
                expires_at,
            })?;
            state.inventory.record_audit_event(
                "auto-grant-trust",
                &format!("{}:{}@{}", home.user, request.permission, host.hostname),
                Some(&format!("host={} minutes={minutes}", host.label)),
            )?;
            let receipt = LockfilePayload {
                v: 1,
                user: home.user.clone(),
                kind: requests::RECEIPT_KIND.into(),
                permission: request.permission.clone(),
                duration_minutes: None,
                message: String::new(),
                status: Some(requests::STATUS_AUTO_GRANTED.into()),
                created_at: now_secs(),
                nonce: uuid::Uuid::new_v4().to_string(),
                expires_at: Some(expires_at),
            };
            if let Some(key) = home.key.as_deref() {
                if let Ok(encoded) = requests::encode_lockfile(&receipt, key) {
                    let _ = write_home_lockfile(app, host, &home.user, &encoded).await;
                }
            }
            state
                .inventory
                .remove_permission_request(&host.id, &home.user)?;
            report.auto_granted.push(home.user);
        } else {
            state.inventory.save_permission_request(&request)?;
            report.pending.push(request);
        }
    }

    Ok(report)
}

async fn revoke_tampered_user(
    app: &AppHandle,
    state: &AppState,
    host: &Host,
    username: &str,
    lockfile_content: &str,
) -> Result<(), CommandError> {
    let script = format!(
        "{}\nrm -f /home/'{}'/.sashimi-lockfile",
        permissions::revoke_all_script(username),
        username
    );
    let output = run_sudo_script_output(app, host, &script).await?;
    let _ = ensure_success(output);
    state.inventory.clear_temporary_grants(&host.id, username)?;
    state
        .inventory
        .remove_permission_request(&host.id, username)?;
    state.inventory.record_audit_event(
        "tamper-revoke",
        &format!("{username}@{}", host.hostname),
        Some(&format!(
            "host={} lockfile_bytes={}",
            host.label,
            lockfile_content.len()
        )),
    )?;
    Ok(())
}

async fn read_host_client_key(
    app: &AppHandle,
    host: &Host,
    username: &str,
) -> Result<String, CommandError> {
    let command = format!("cat /var/lib/sashimi/client-keys/'{}'.key", username);
    let output = super::sudo::run_sudo(app, host, &command).await?;
    ensure_success(output.clone())?;
    Ok(output.stdout.trim().to_string())
}

async fn write_home_lockfile(
    app: &AppHandle,
    host: &Host,
    username: &str,
    content: &str,
) -> Result<(), CommandError> {
    let encoded = BASE64_STANDARD.encode(content.as_bytes());
    let command = format!(
        "umask 077; printf '%s' '{encoded}' | base64 -d > /home/'{username}'/.sashimi-lockfile; \
         chmod 600 /home/'{username}'/.sashimi-lockfile"
    );
    let output = run_sudo_script_output(app, host, &command).await?;
    ensure_success(output)
}
