use sashimi_core::{
    docker::{
        self, clamp_log_tail, parse_containers, truncate_logs, DockerAction, DockerLogs,
        MAX_LOG_BYTES,
    },
    inventory::Host,
    system_users,
};
use serde::Serialize;
use tauri::{AppHandle, Manager, State};

use super::{
    capabilities,
    remote::{self, RemoteOutput},
    sudo::{self, ensure_success},
    CommandError,
};
use crate::AppState;

const LIST_SCRIPT: &str = "set -e; docker ps -a --format '{{json .}}'; echo '@@INSPECT'; docker ps -aq | xargs -r docker inspect --format '{{json .}}'";
const GPASSWD: &str = "/usr/bin/gpasswd";

#[derive(Debug, Clone, Serialize)]
pub struct DockerContainer {
    pub id: String,
    pub name: String,
    pub image: String,
    pub state: String,
    pub status: String,
    pub health: Option<String>,
    pub exit_code: Option<i64>,
    pub started_at: Option<String>,
    pub finished_at: Option<String>,
    pub ports: Vec<String>,
    pub restart_policy: Option<String>,
}

impl From<docker::DockerContainer> for DockerContainer {
    fn from(value: docker::DockerContainer) -> Self {
        Self {
            id: value.id,
            name: value.name,
            image: value.image,
            state: value.state,
            status: value.status,
            health: value.health,
            exit_code: value.exit_code,
            started_at: value.started_at,
            finished_at: value.finished_at,
            ports: value.ports,
            restart_policy: value.restart_policy,
        }
    }
}

#[tauri::command]
pub async fn list_docker_containers(
    app: AppHandle,
    state: State<'_, AppState>,
    host_id: String,
) -> Result<Vec<DockerContainer>, CommandError> {
    let host = state.inventory.get_host(&host_id)?;
    let output = run_docker(&app, &host, LIST_SCRIPT).await?;
    let containers = parse_containers(&output.stdout)?;
    Ok(containers.into_iter().map(Into::into).collect())
}

#[tauri::command]
pub async fn get_docker_container_logs(
    app: AppHandle,
    state: State<'_, AppState>,
    host_id: String,
    container: String,
    tail: Option<u32>,
) -> Result<DockerLogs, CommandError> {
    docker::validate_container_ref(&container)?;
    let host = state.inventory.get_host(&host_id)?;
    let tail = clamp_log_tail(tail);
    let command = format!(
        "docker logs --tail {tail} --timestamps {} 2>&1",
        remote::shell_single_quote(&container)
    );
    let output = run_docker(&app, &host, &command).await?;
    let (content, truncated) = truncate_logs(&output.stdout, MAX_LOG_BYTES);
    Ok(DockerLogs {
        container,
        content,
        truncated,
    })
}

#[tauri::command]
pub async fn docker_container_action(
    app: AppHandle,
    state: State<'_, AppState>,
    host_id: String,
    container: String,
    action: String,
    force: Option<bool>,
) -> Result<(), CommandError> {
    let action = DockerAction::parse(&action)?;
    docker::validate_container_ref(&container)?;
    let host = state.inventory.get_host(&host_id)?;
    let command = docker_action_command(action, &container, force.unwrap_or(false));
    run_docker(&app, &host, &command).await?;

    state.inventory.record_audit_event(
        &format!("docker-{}", action.as_str()),
        &format!("{container}@{}", host.hostname),
        Some(&format!("host={}", host.label)),
    )?;
    Ok(())
}

#[tauri::command]
pub async fn set_docker_group_access(
    app: AppHandle,
    state: State<'_, AppState>,
    host_id: String,
    username: String,
    enabled: bool,
) -> Result<(), CommandError> {
    if !system_users::is_valid_username(&username) {
        return Err(CommandError::new("nome de usuário inválido"));
    }
    let host = state.inventory.get_host(&host_id)?;
    capabilities::require_permanent_admin(&app, state.inner(), &host).await?;
    let script = set_docker_group_script(&username, enabled);
    sudo::run_sudo_script(&app, &host, &script).await?;

    let action = if enabled {
        "grant-docker-access"
    } else {
        "revoke-docker-access"
    };
    state.inventory.record_audit_event(
        action,
        &format!("{username}@{}", host.hostname),
        Some(&format!("host={}", host.label)),
    )?;
    Ok(())
}

async fn run_docker(
    app: &AppHandle,
    host: &Host,
    script: &str,
) -> Result<RemoteOutput, CommandError> {
    let output = remote::run(app, host, script, None).await?;
    if output.exit_code == Some(0) {
        return Ok(output);
    }
    if is_permission_denied(&output)
        && capabilities::ensure_capabilities(app, app.state::<AppState>().inner(), host)
            .await?
            .sudo
            .is_admin()
    {
        let escalated = sudo::run_sudo_script_output(app, host, script).await?;
        ensure_success(escalated.clone())?;
        return Ok(escalated);
    }
    ensure_success(output.clone())?;
    Ok(output)
}

fn docker_action_command(action: DockerAction, container: &str, force: bool) -> String {
    let quoted = remote::shell_single_quote(container);
    match action {
        DockerAction::Start => format!("docker start {quoted}"),
        DockerAction::Stop => format!("docker stop {quoted}"),
        DockerAction::Restart => format!("docker restart {quoted}"),
        DockerAction::Remove if force => format!("docker rm -f {quoted}"),
        DockerAction::Remove => format!("docker rm {quoted}"),
    }
}

fn is_permission_denied(output: &RemoteOutput) -> bool {
    let combined = format!("{}\n{}", output.stderr, output.stdout).to_lowercase();
    combined.contains("permission denied") || combined.contains("access denied")
}

fn set_docker_group_script(user: &str, enabled: bool) -> String {
    let quoted_user = remote::shell_single_quote(user);
    let membership = if enabled {
        format!("{GPASSWD} -a {quoted_user} docker")
    } else {
        format!("{GPASSWD} -d {quoted_user} docker || true")
    };
    format!(
        "set -e\ngetent group docker >/dev/null || {{ echo 'grupo docker nao existe no host'; exit 1; }}\n{membership}"
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use sashimi_core::docker::REPORT_MARKER;

    #[test]
    fn builds_docker_group_scripts() {
        let grant = set_docker_group_script("debian", true);
        assert!(grant.contains("/usr/bin/gpasswd -a 'debian' docker"));
        assert!(grant.contains("getent group docker"));

        let revoke = set_docker_group_script("web", false);
        assert!(revoke.contains("/usr/bin/gpasswd -d 'web' docker || true"));
    }

    #[test]
    fn detects_permission_denied() {
        let output = RemoteOutput {
            stdout: String::new(),
            stderr: "Got permission denied while trying to connect to the Docker daemon socket"
                .into(),
            exit_code: Some(1),
        };
        assert!(is_permission_denied(&output));
        assert!(!is_permission_denied(&RemoteOutput {
            stdout: "docker: command not found".into(),
            stderr: String::new(),
            exit_code: Some(127),
        }));
    }

    #[test]
    fn builds_action_commands() {
        assert_eq!(
            docker_action_command(DockerAction::Start, "web", false),
            "docker start 'web'"
        );
        assert_eq!(
            docker_action_command(DockerAction::Stop, "web", false),
            "docker stop 'web'"
        );
        assert_eq!(
            docker_action_command(DockerAction::Restart, "web", false),
            "docker restart 'web'"
        );
        assert_eq!(
            docker_action_command(DockerAction::Remove, "web", false),
            "docker rm 'web'"
        );
        assert_eq!(
            docker_action_command(DockerAction::Remove, "web", true),
            "docker rm -f 'web'"
        );
    }

    #[test]
    fn list_script_has_marker() {
        assert!(LIST_SCRIPT.contains(REPORT_MARKER));
    }
}
