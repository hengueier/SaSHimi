use serde::Serialize;

use super::CommandError;
#[cfg(target_os = "linux")]
use crate::AppState;

#[derive(Debug, Clone, Serialize)]
pub struct TerminalSessionInfo {
    pub id: String,
    pub r#type: String,
    pub label: String,
}

#[cfg(target_os = "linux")]
use sashimi_core::inventory::AuthMethod;
#[cfg(target_os = "linux")]
use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
};
#[cfg(target_os = "linux")]
use tauri::{AppHandle, Emitter, Manager, State};
#[cfg(target_os = "linux")]
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    sync::mpsc,
};
#[cfg(target_os = "linux")]
use uuid::Uuid;
#[cfg(target_os = "linux")]
use zeroize::Zeroizing;

#[cfg(target_os = "linux")]
struct TerminalSession {
    id: String,
    r#type: String,
    label: String,
    tx: mpsc::UnboundedSender<Vec<u8>>,
    resize_tx: mpsc::UnboundedSender<(u16, u16)>,
}

#[cfg(target_os = "linux")]
#[derive(Default)]
pub struct TerminalState {
    sessions: Arc<Mutex<HashMap<String, TerminalSession>>>,
}

#[cfg(not(target_os = "linux"))]
#[derive(Default)]
pub struct TerminalState;

#[cfg(target_os = "linux")]
fn emit_output(app: &AppHandle, session_id: &str, data: &[u8]) {
    let _ = app.emit(
        "terminal-output",
        serde_json::json!({ "sessionId": session_id, "data": String::from_utf8_lossy(data) }),
    );
}

#[cfg(target_os = "linux")]
fn known_hosts_marker(hostname: &str, port: u16) -> String {
    let host = if hostname.contains(':') && !hostname.starts_with('[') {
        format!("[{hostname}]")
    } else {
        hostname
            .trim_matches(|character| character == '[' || character == ']')
            .to_string()
    };
    if port == 22 {
        format!("[{host}]")
    } else {
        format!("[{host}]:{port}")
    }
}

#[cfg(target_os = "linux")]
fn ensure_known_hosts(
    app: &AppHandle,
    host: &sashimi_core::inventory::Host,
    observation: &sashimi_core::ssh::HostKeyObservation,
) -> Result<std::path::PathBuf, CommandError> {
    let Some(public_key_line) = observation.public_key_line.as_deref() else {
        return Err(CommandError::new(
            "chave de host indisponível para verificar a conexão",
        ));
    };
    let mut fields = public_key_line.split_whitespace();
    let key_type = fields
        .next()
        .ok_or_else(|| CommandError::new("linha de chave de host inválida"))?;
    let key_blob = fields
        .next()
        .ok_or_else(|| CommandError::new("linha de chave de host inválida"))?;
    if key_blob.is_empty() {
        return Err(CommandError::new("linha de chave de host inválida"));
    }
    let data_dir = app.path().app_data_dir()?;
    let known_hosts = data_dir.join("known_hosts");
    let mut content = std::fs::read_to_string(&known_hosts).unwrap_or_default();
    if !content.is_empty() && !content.ends_with('\n') {
        content.push('\n');
    }
    let marker = known_hosts_marker(&host.hostname, host.port);
    if content.lines().any(|line| line.starts_with(&marker)) {
        return Ok(known_hosts);
    }
    content.push_str(&format!("{marker} {key_type} {key_blob}\n"));
    std::fs::write(&known_hosts, content)?;
    Ok(known_hosts)
}

#[cfg(target_os = "linux")]
fn ssh_args(
    app: &AppHandle,
    host: &sashimi_core::inventory::Host,
    known_hosts: &std::path::Path,
) -> Vec<String> {
    let mut args = vec![
        "-o".to_string(),
        format!("UserKnownHostsFile={}", known_hosts.display()),
        "-o".to_string(),
        "StrictHostKeyChecking=yes".to_string(),
        "-p".to_string(),
        host.port.to_string(),
        "--".to_string(),
        format!("{}@{}", host.username, host.hostname),
    ];

    if matches!(host.auth_method, AuthMethod::Key) {
        for path in &host.identity_files {
            args.push("-i".to_string());
            args.push(
                crate::commands::ssh::expand_path(app, path)
                    .to_string_lossy()
                    .to_string(),
            );
        }
    }

    args
}

#[cfg(target_os = "linux")]
#[tauri::command]
pub async fn terminal_spawn(
    app: AppHandle,
    state: State<'_, AppState>,
    r#type: String,
    host_id: Option<String>,
) -> Result<TerminalSessionInfo, CommandError> {
    let sessions = state.inner().terminal_sessions.sessions.clone();

    let (mut pty, pts) = pty_process::open()
        .map_err(|err| CommandError::new(format!("failed to allocate PTY: {err}")))?;

    let (label, pty_cmd, initial_input) = match r#type.as_str() {
        "local" => {
            let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/bash".to_string());
            let mut cmd = pty_process::Command::new(&shell);
            cmd = cmd.env("TERM", "xterm-256color");
            ("Local shell".to_string(), cmd, None)
        }
        "ssh" => {
            let host_id = host_id.ok_or_else(|| CommandError::new("missing hostId"))?;
            let host = state.inventory.get_host(&host_id)?;
            let target = super::ssh::build_target(&host);
            let observation = sashimi_core::ssh::verify_host_key(&target).await?;
            let _ = state
                .inventory
                .record_connection(&host_id, &observation.fingerprint);
            let known_hosts = ensure_known_hosts(&app, &host, &observation)?;
            let args = ssh_args(&app, &host, &known_hosts);
            let mut cmd = pty_process::Command::new("ssh");
            cmd = cmd.args(&args).env("TERM", "xterm-256color");
            let password = crate::commands::credentials::ssh_password(&host_id)
                .ok()
                .map(|secret| Zeroizing::new(format!("{}\n", secret.as_str())));
            (format!("SSH: {}", host.label), cmd, password)
        }
        other => return Err(CommandError::new(format!("unknown terminal type: {other}"))),
    };

    let mut child = pty_cmd
        .spawn(pts)
        .map_err(|err| CommandError::new(format!("failed to spawn terminal: {err}")))?;

    if let Some(data) = &initial_input {
        let _ = pty.write_all(data.as_bytes()).await;
    }

    let id = Uuid::new_v4().to_string();
    let (tx, mut rx) = mpsc::unbounded_channel::<Vec<u8>>();
    let (resize_tx, mut resize_rx) = mpsc::unbounded_channel::<(u16, u16)>();

    state
        .inner()
        .terminal_sessions
        .sessions
        .lock()
        .unwrap()
        .insert(
            id.clone(),
            TerminalSession {
                id: id.clone(),
                r#type: r#type.clone(),
                label: label.clone(),
                tx,
                resize_tx,
            },
        );

    let session_id = id.clone();
    let app_clone = app.clone();
    tokio::spawn(async move {
        let mut buffer = [0u8; 4096];
        let mut pending_resize: Option<(u16, u16)> = None;
        let mut pending_output: Vec<u8> = Vec::new();
        let mut ready = false;
        let mut resize_open = true;

        loop {
            if let Some((rows, cols)) = pending_resize.take() {
                let _ = pty.resize(pty_process::Size::new(rows, cols));
                if !ready {
                    ready = true;
                    if !pending_output.is_empty() {
                        emit_output(&app_clone, &session_id, &pending_output);
                        pending_output.clear();
                    }
                }
            }

            tokio::select! {
                result = pty.read(&mut buffer) => {
                    match result {
                        Ok(0) => break,
                        Ok(n) => {
                            if ready {
                                emit_output(&app_clone, &session_id, &buffer[..n]);
                            } else {
                                pending_output.extend_from_slice(&buffer[..n]);
                            }
                        }
                        Err(_) => break,
                    }
                }
                data = rx.recv() => {
                    match data {
                        Some(data) => {
                            if !ready {
                                ready = true;
                                if !pending_output.is_empty() {
                                    emit_output(&app_clone, &session_id, &pending_output);
                                    pending_output.clear();
                                }
                            }
                            let _ = pty.write_all(&data).await;
                        }
                        None => {
                            let _ = child.kill().await;
                            break;
                        }
                    }
                }
                size = resize_rx.recv(), if resize_open => {
                    match size {
                        Some(size) => pending_resize = Some(size),
                        None => resize_open = false,
                    }
                }
            }
        }

        let _ = child.wait().await;
        let _ = sessions.lock().unwrap().remove(&session_id);
    });

    Ok(TerminalSessionInfo { id, r#type, label })
}

#[cfg(target_os = "linux")]
#[tauri::command]
pub fn terminal_input(
    state: State<'_, AppState>,
    session_id: String,
    data: String,
) -> Result<(), CommandError> {
    let sessions = state.inner().terminal_sessions.sessions.lock().unwrap();
    let session = sessions
        .get(&session_id)
        .ok_or_else(|| CommandError::new("session not found"))?;
    session
        .tx
        .send(data.into_bytes())
        .map_err(|_| CommandError::new("session closed"))?;
    Ok(())
}

#[cfg(target_os = "linux")]
#[tauri::command]
pub fn terminal_resize(
    state: State<'_, AppState>,
    session_id: String,
    rows: u16,
    cols: u16,
) -> Result<(), CommandError> {
    let sessions = state.inner().terminal_sessions.sessions.lock().unwrap();
    let session = sessions
        .get(&session_id)
        .ok_or_else(|| CommandError::new("session not found"))?;
    session
        .resize_tx
        .send((rows, cols))
        .map_err(|_| CommandError::new("session closed"))?;
    Ok(())
}

#[cfg(target_os = "linux")]
#[tauri::command]
pub fn terminal_close(state: State<'_, AppState>, session_id: String) -> Result<(), CommandError> {
    state
        .inner()
        .terminal_sessions
        .sessions
        .lock()
        .unwrap()
        .remove(&session_id);
    Ok(())
}

#[cfg(target_os = "linux")]
#[tauri::command]
pub fn terminal_list(state: State<'_, AppState>) -> Result<Vec<TerminalSessionInfo>, CommandError> {
    let sessions = state.inner().terminal_sessions.sessions.lock().unwrap();
    let infos = sessions
        .values()
        .map(|session| TerminalSessionInfo {
            id: session.id.clone(),
            r#type: session.r#type.clone(),
            label: session.label.clone(),
        })
        .collect();
    Ok(infos)
}

#[cfg(not(target_os = "linux"))]
fn unsupported() -> CommandError {
    CommandError::new("interactive terminal is only available on Linux")
}

#[cfg(not(target_os = "linux"))]
#[tauri::command]
pub fn terminal_spawn() -> Result<TerminalSessionInfo, CommandError> {
    Err(unsupported())
}

#[cfg(not(target_os = "linux"))]
#[tauri::command]
pub fn terminal_input() -> Result<(), CommandError> {
    Err(unsupported())
}

#[cfg(not(target_os = "linux"))]
#[tauri::command]
pub fn terminal_resize() -> Result<(), CommandError> {
    Err(unsupported())
}

#[cfg(not(target_os = "linux"))]
#[tauri::command]
pub fn terminal_close() -> Result<(), CommandError> {
    Ok(())
}

#[cfg(not(target_os = "linux"))]
#[tauri::command]
pub fn terminal_list() -> Result<Vec<TerminalSessionInfo>, CommandError> {
    Ok(Vec::new())
}
