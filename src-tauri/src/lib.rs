mod commands;

use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
};

use sashimi_core::Inventory;
use tauri::Manager;
use tokio::sync::{watch, Semaphore};

use commands::terminal::TerminalState;

// TODO: Move AppState to it's own files ?
pub struct AppState {
    pub inventory: Inventory,
    pub runs: Arc<Mutex<HashMap<String, watch::Sender<bool>>>>,
    pub terminal_sessions: TerminalState,
    pub demand_pool: Arc<Semaphore>,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&data_dir)?;
            let db_path = data_dir.join("sashimi.db");
            migrate_legacy_database(app, &db_path)?;
            let inventory = Inventory::open(db_path)?;
            app.manage(AppState {
                inventory,
                runs: Arc::new(Mutex::new(HashMap::new())),
                terminal_sessions: TerminalState::default(),
                demand_pool: Arc::new(Semaphore::new(2)),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::inventory::list_hosts,
            commands::inventory::get_host,
            commands::inventory::create_host,
            commands::inventory::update_host,
            commands::inventory::delete_host,
            commands::inventory::delete_hosts,
            commands::capabilities::get_host_capabilities,
            commands::capabilities::refresh_host_capabilities,
            commands::requests::create_permission_request,
            commands::requests::get_permission_request_status,
            commands::requests::cancel_permission_request,
            commands::requests::list_permission_requests,
            commands::requests::check_permission_requests,
            commands::requests::respond_permission_request,
            commands::credentials::set_sudo_password,
            commands::credentials::clear_sudo_password,
            commands::credentials::has_sudo_password,
            commands::credentials::set_ssh_password,
            commands::credentials::clear_ssh_password,
            commands::credentials::has_ssh_password,
            commands::users::list_system_users,
            commands::keys::list_ssh_keys,
            commands::keys::generate_ssh_key,
            commands::keys::install_public_key,
            commands::keys::delete_ssh_key,
            commands::keys::test_key_on_host,
            commands::sudo::set_user_sudo,
            commands::sudo::grant_timed_sudo,
            commands::sudo::cancel_timed_sudo,
            commands::sudo::list_timed_sudo,
            commands::scheduler::list_remote_jobs,
            commands::scheduler::create_remote_job,
            commands::scheduler::cancel_remote_job,
            commands::scheduler::run_remote_job_now,
            commands::scheduler::remote_job_logs,
            commands::snippets::list_snippets,
            commands::snippets::create_snippet,
            commands::snippets::update_snippet,
            commands::snippets::delete_snippet,
            commands::audit::list_audit_events,
            commands::sftp::list_remote_dir,
            commands::sftp::read_remote_file,
            commands::sftp::write_remote_file,
            commands::sftp::create_remote_file,
            commands::sftp::create_remote_dir,
            commands::sftp::rename_remote_path,
            commands::sftp::delete_remote_path,
            commands::sftp::upload_remote_file,
            commands::sftp::download_remote_file,
            commands::ssh::check_host,
            commands::runner::start_command_run,
            commands::runner::cancel_command_run,
            commands::ssh_config::read_ssh_config,
            commands::ssh_config::export_ssh_config,
            commands::ssh_config::save_ssh_config_export,
            commands::terminal::terminal_spawn,
            commands::terminal::terminal_input,
            commands::terminal::terminal_resize,
            commands::terminal::terminal_close,
            commands::terminal::terminal_list,
            commands::disk::get_disk_usage,
            commands::docker::list_docker_containers,
            commands::docker::get_docker_container_logs,
            commands::docker::docker_container_action,
            commands::docker::set_docker_group_access,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

// TODO: This shouldn't be just a script ?
fn migrate_legacy_database(
    app: &tauri::App,
    db_path: &std::path::Path,
) -> Result<(), Box<dyn std::error::Error>> {
    use std::path::Path;

    if db_path.exists() {
        return Ok(());
    }

    let legacy_db = app
        .path()
        .data_dir()?
        .join("dev.clusterbuddy.desktop")
        .join("cluster-buddy.db");
    if !legacy_db.exists() {
        return Ok(());
    }

    for suffix in ["", "-wal", "-shm"] {
        let mut from = legacy_db.clone().into_os_string();
        from.push(suffix);
        let mut to = db_path.as_os_str().to_os_string();
        to.push(suffix);

        if Path::new(&from).exists() {
            std::fs::copy(&from, &to)?;
        }
    }

    Ok(())
}
