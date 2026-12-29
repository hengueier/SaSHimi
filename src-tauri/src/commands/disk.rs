use sashimi_core::{
    inventory::Host,
    ssh::{self, CommandStream},
};
use serde::Serialize;
use tauri::{AppHandle, State};
use tokio::sync::watch;

use super::{
    credentials::ssh_password,
    remote::RemoteOutput,
    ssh::{build_auth, build_target},
    CommandError,
};
use crate::AppState;

#[derive(Debug, Clone, Serialize)]
pub struct DiskUsage {
    pub total: u64,
    pub used: u64,
    pub available: u64,
    pub percent: u8,
}

fn parse_df_output(output: &str) -> Result<DiskUsage, CommandError> {
    let lines: Vec<&str> = output.lines().collect();
    if lines.len() < 2 {
        return Err(CommandError::new("unexpected df output"));
    }

    // df -B1 output format:
    // Filesystem     1B-blocks      Used Available Capacity Mounted on
    // /dev/sda1      1000000000  450000000 550000000  45%    /
    let fields: Vec<&str> = lines[1].split_whitespace().collect();
    if fields.len() < 5 {
        return Err(CommandError::new("unexpected df output"));
    }

    let total: u64 = fields[1]
        .parse()
        .map_err(|_| CommandError::new("failed to parse total bytes"))?;
    let used: u64 = fields[2]
        .parse()
        .map_err(|_| CommandError::new("failed to parse used bytes"))?;
    let available: u64 = fields[3]
        .parse()
        .map_err(|_| CommandError::new("failed to parse available bytes"))?;

    let percent: u8 = fields[4]
        .trim_end_matches('%')
        .parse()
        .unwrap_or(0);

    Ok(DiskUsage {
        total,
        used,
        available,
        percent,
    })
}

#[tauri::command]
pub async fn get_disk_usage(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<DiskUsage, CommandError> {
    let host = state.inventory.get_host(&id)?;

    // Acquire permit from the shared demand pool (max 2 concurrent)
    let permit = state.inner().demand_pool.acquire().await.map_err(|e| CommandError::new(format!("failed to acquire disk permit: {e}")))?;

    let auth = build_auth(&app, &host)?;
    let target = build_target(&host);

    let (_cancel_tx, mut cancel) = watch::channel(false);
    let mut output = RemoteOutput::default();

    let result = ssh::exec_command_streaming(
        &target,
        &auth,
        "df -B1 /",
        None,
        &mut cancel,
        |stream, data| match stream {
            CommandStream::Stdout => output.stdout.push_str(&String::from_utf8_lossy(data)),
            CommandStream::Stderr => output.stderr.push_str(&String::from_utf8_lossy(data)),
        },
    )
    .await?;

    drop(permit);

    if result.exit_code != Some(0) {
        return Err(CommandError::new(format!(
            "df command failed with exit code {:?}: {}",
            result.exit_code, output.stderr.trim()
        )));
    }

    parse_df_output(&output.stdout)
}
