use sashimi_core::ssh_config::{self, SshConfigEntry};
use serde::Serialize;
use tauri::{AppHandle, Manager, State};

use super::{local_path, CommandError};
use crate::AppState;

#[derive(Debug, Serialize)]
pub struct SshConfigPreview {
    pub path: String,
    pub entries: Vec<SshConfigEntry>,
}

#[tauri::command]
pub fn read_ssh_config(app: AppHandle) -> Result<SshConfigPreview, CommandError> {
    let home = app.path().home_dir()?;
    let path = home.join(".ssh").join("config");
    let entries = match ssh_config::parse_file(&path, &home) {
        Ok(entries) => entries,
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => Vec::new(),
        Err(err) => return Err(err.into()),
    };

    Ok(SshConfigPreview {
        path: path.display().to_string(),
        entries,
    })
}

#[tauri::command]
pub fn export_ssh_config(state: State<'_, AppState>) -> Result<String, CommandError> {
    let hosts = state.inventory.list_hosts()?;
    Ok(ssh_config::render(&hosts)?)
}

#[tauri::command]
pub fn save_ssh_config_export(
    app: AppHandle,
    content: String,
    path: String,
) -> Result<String, CommandError> {
    let target = local_path::resolve_local_path(&app, &path)?;
    local_path::write_private_file(&target, &content)
        .map_err(|err| CommandError::new(format!("falha ao salvar arquivo: {err}")))?;
    Ok(target.display().to_string())
}
