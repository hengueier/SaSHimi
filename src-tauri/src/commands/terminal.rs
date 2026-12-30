use serde::Serialize;
use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
};
use tauri::{AppHandle, Emitter, State};
use tokio::sync::mpsc;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use uuid::Uuid;

use sashimi_core::inventory::AuthMethod;
use super::credentials::ssh_password;
use super::CommandError;
use crate::AppState;

#[derive(Debug, Clone, Serialize)]
pub struct TerminalSessionInfo {
    pub id: String,
    pub r#type: String,
    pub label: String,
}

struct TerminalSession {
    pub id: String,
    pub r#type: String,
    pub label: String,
    pub tx: mpsc::UnboundedSender<Vec<u8>>,
}

#[derive(Default)]
pub struct TerminalState {
    pub sessions: Arc<Mutex<HashMap<String, TerminalSession>>>,
}

fn emit_output(app: &AppHandle, session_id: &str, data: &[u8]) {
    let _ = app.emit(
        "terminal-output",
        serde_json::json!({ "sessionId": session_id, "data": String::from_utf8_lossy(data) }),
    );
}

#[tauri::command]
pub async fn terminal_spawn(
    app: AppHandle,
    state: State<'_, AppState>,
    payload: serde_json::Value,
) -> Result<TerminalSessionInfo, CommandError> {
    let type_str = payload
        .get("type")
        .and_then(|v| v.as_str())
        .ok_or_else(|| CommandError::new("missing type"))?;

    let id = Uuid::new_v4().to_string();
    let (tx, mut rx) = mpsc::unbounded_channel::<Vec<u8>>();

    match type_str {
        "local" => {
            let label = "Local shell".to_string();
            let app_clone = app.clone();
            let state_clone = state.inner().clone();
            let session_id = id.clone();
            let sessions = state_clone.terminal_sessions.sessions.clone();

            tauri::async_runtime::spawn(async move {
                let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/bash".to_string());

                let (mut pty, pts) = match pty_process::open() {
                    Ok(pair) => pair,
                    Err(err) => {
                        emit_output(
                            &app_clone,
                            &session_id,
                            format!("failed to allocate PTY: {err}\n").as_bytes(),
                        );
                        return;
                    }
                };

                let mut pty_cmd = pty_process::Command::new(&shell);
                pty_cmd = pty_cmd.env("TERM", "xterm-256color");

                let mut child = match pty_cmd.spawn(pts) {
                    Ok(child) => child,
                    Err(err) => {
                        emit_output(
                            &app_clone,
                            &session_id,
                            format!("failed to spawn shell: {err}\n").as_bytes(),
                        );
                        return;
                    }
                };

                let session_id_clone = session_id.clone();
                let sessions_clone = sessions.clone();
                let app_for_reader = app_clone.clone();

                tokio::spawn(async move {
                    let _ = child.wait().await;
                    let _ = sessions_clone.lock().unwrap().remove(&session_id_clone);
                });

                let session_id_clone2 = session_id.clone();
                let app_for_reader2 = app_clone.clone();

                tokio::spawn(async move {
                    let mut buffer = [0u8; 4096];
                    loop {
                        tokio::select! {
                            result = pty.read(&mut buffer) => {
                                match result {
                                    Ok(0) => break,
                                    Ok(n) => {
                                        let data = buffer[..n].to_vec();
                                        emit_output(&app_for_reader2, &session_id_clone2, &data);
                                    }
                                    Err(_) => break,
                                }
                            }
                            data = rx.recv() => {
                                match data {
                                    Some(data) => {
                                        let _ = pty.write_all(&data).await;
                                    }
                                    None => break,
                                }
                            }
                        }
                    }
                });
            });

            let session_info = TerminalSessionInfo {
                id: id.clone(),
                r#type: type_str.to_string(),
                label: label.clone(),
            };

            state
                .inner()
                .terminal_sessions
                .sessions
                .lock()
                .unwrap()
                .insert(id.clone(), TerminalSession { id: id.clone(), r#type: type_str.to_string(), label, tx });

            Ok(session_info)
        }
        "ssh" => {
            let host_id = payload
                .get("hostId")
                .and_then(|v| v.as_str())
                .ok_or_else(|| CommandError::new("missing hostId"))?
                .to_string();

            let host = state.inner().inventory.get_host(&host_id)?;
            let label = format!("SSH: {}", host.label);

            let identity_files: Vec<String> = match host.auth_method {
                AuthMethod::Key => host
                    .identity_files
                    .iter()
                    .map(|path| path.trim().to_string())
                    .collect(),
                _ => vec![],
            };

            let app_clone = app.clone();
            let state_clone = state.inner().clone();
            let session_id = id.clone();
            let sessions = state_clone.terminal_sessions.sessions.clone();
            let username = host.username.clone();
            let hostname = host.hostname.clone();
            let port = host.port;

            tauri::async_runtime::spawn(async move {
                let ssh_password_opt = ssh_password(&host_id).ok();

                let mut ssh_args = vec![
                    "-o".to_string(),
                    "StrictHostKeyChecking=accept-new".to_string(),
                    "-o".to_string(),
                    "UserKnownHostsFile=/dev/null".to_string(),
                    "-p".to_string(),
                    port.to_string(),
                    format!("{}@{}", username, hostname),
                ];

                for identity in &identity_files {
                    ssh_args.push("-i".to_string());
                    ssh_args.push(identity.clone());
                }

                let (mut pty, pts) = match pty_process::open() {
                    Ok(pair) => pair,
                    Err(err) => {
                        emit_output(
                            &app_clone,
                            &session_id,
                            format!("failed to allocate PTY: {err}\n").as_bytes(),
                        );
                        return;
                    }
                };

                let mut ssh_args = vec![
                    "-o".to_string(),
                    "StrictHostKeyChecking=accept-new".to_string(),
                    "-o".to_string(),
                    "UserKnownHostsFile=/dev/null".to_string(),
                    "-p".to_string(),
                    port.to_string(),
                    format!("{}@{}", username, hostname),
                ];

                let mut pty_cmd = pty_process::Command::new("ssh");
                pty_cmd = pty_cmd.args(&ssh_args).env("TERM", "xterm-256color");

                let mut child = match pty_cmd.spawn(pts) {
                    Ok(child) => child,
                    Err(err) => {
                        emit_output(
                            &app_clone,
                            &session_id,
                            format!("failed to spawn ssh: {err}\n").as_bytes(),
                        );
                        return;
                    }
                };

                if let Some(password) = ssh_password_opt {
                    let password_str = &*password;
                    let _ = pty.write_all(format!("{}\n", password_str).as_bytes()).await;
                }

                let session_id_clone = session_id.clone();
                let sessions_clone = sessions.clone();
                let app_for_reader = app_clone.clone();

                tokio::spawn(async move {
                    let _ = child.wait().await;
                    let _ = sessions_clone.lock().unwrap().remove(&session_id_clone);
                });

                let session_id_clone2 = session_id.clone();
                let app_for_reader2 = app_clone.clone();

                tokio::spawn(async move {
                    let mut buffer = [0u8; 4096];
                    loop {
                        tokio::select! {
                            result = pty.read(&mut buffer) => {
                                match result {
                                    Ok(0) => break,
                                    Ok(n) => {
                                        let data = buffer[..n].to_vec();
                                        emit_output(&app_for_reader2, &session_id_clone2, &data);
                                    }
                                    Err(_) => break,
                                }
                            }
                            data = rx.recv() => {
                                match data {
                                    Some(data) => {
                                        let _ = pty.write_all(&data).await;
                                    }
                                    None => break,
                                }
                            }
                        }
                    }
                });
            });

            let session_info = TerminalSessionInfo {
                id: id.clone(),
                r#type: type_str.to_string(),
                label: label.clone(),
            };

            state
                .inner()
                .terminal_sessions
                .sessions
                .lock()
                .unwrap()
                .insert(id.clone(), TerminalSession { id: id.clone(), r#type: type_str.to_string(), label, tx });

            Ok(session_info)
        }
        _ => Err(CommandError::new(format!("unknown terminal type: {type_str}"))),
    }
}

#[tauri::command]
pub fn terminal_input(
    state: State<'_, AppState>,
    payload: serde_json::Value,
) -> Result<(), CommandError> {
    let session_id = payload
        .get("sessionId")
        .and_then(|v| v.as_str())
        .ok_or_else(|| CommandError::new("missing sessionId"))?;
    let data = payload
        .get("data")
        .and_then(|v| v.as_str())
        .ok_or_else(|| CommandError::new("missing data"))?;

    let sessions = state.inner().terminal_sessions.sessions.lock().unwrap();
    let session = sessions.get(session_id).ok_or_else(|| CommandError::new("session not found"))?;
    let bytes = data.as_bytes().to_vec();
    let _ = session.tx.send(bytes);
    Ok(())
}

#[tauri::command]
pub fn terminal_close(
    state: State<'_, AppState>,
    payload: serde_json::Value,
) -> Result<(), CommandError> {
    let session_id = payload
        .get("sessionId")
        .and_then(|v| v.as_str())
        .ok_or_else(|| CommandError::new("missing sessionId"))?;

    let mut sessions = state.inner().terminal_sessions.sessions.lock().unwrap();
    sessions.remove(session_id);
    Ok(())
}

#[tauri::command]
pub fn terminal_list(
    state: State<'_, AppState>,
) -> Result<Vec<TerminalSessionInfo>, CommandError> {
    let sessions = state.inner().terminal_sessions.sessions.lock().unwrap();
    let mut infos: Vec<TerminalSessionInfo> = Vec::new();
    for session in sessions.values() {
        infos.push(TerminalSessionInfo {
            id: session.id.clone(),
            r#type: session.r#type.clone(),
            label: session.label.clone(),
        });
    }
    Ok(infos)
}
