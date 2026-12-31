use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::error::{CoreError, Result};

pub const DEFAULT_LOG_TAIL: u32 = 200;
pub const MAX_LOG_TAIL: u32 = 500;
pub const MAX_LOG_BYTES: usize = 256 * 1024;

pub const REPORT_MARKER: &str = "@@INSPECT";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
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

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DockerLogs {
    pub container: String,
    pub content: String,
    pub truncated: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DockerAction {
    Start,
    Stop,
    Restart,
    Remove,
}

impl DockerAction {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Start => "start",
            Self::Stop => "stop",
            Self::Restart => "restart",
            Self::Remove => "remove",
        }
    }

    pub fn parse(value: &str) -> Result<Self> {
        match value {
            "start" => Ok(Self::Start),
            "stop" => Ok(Self::Stop),
            "restart" => Ok(Self::Restart),
            "remove" => Ok(Self::Remove),
            _ => Err(CoreError::Validation(format!(
                "ação docker inválida: {value}"
            ))),
        }
    }
}

pub fn validate_container_ref(value: &str) -> Result<()> {
    let bytes = value.as_bytes();
    if bytes.is_empty()
        || bytes.len() > 128
        || !bytes[0].is_ascii_alphanumeric()
        || !bytes
            .iter()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'.' | b'-'))
    {
        return Err(CoreError::Validation(
            "referência de container inválida".into(),
        ));
    }
    Ok(())
}

pub fn clamp_log_tail(tail: Option<u32>) -> u32 {
    tail.unwrap_or(DEFAULT_LOG_TAIL).clamp(1, MAX_LOG_TAIL)
}

pub fn truncate_logs(content: &str, max_bytes: usize) -> (String, bool) {
    if content.len() <= max_bytes {
        return (content.to_string(), false);
    }
    let mut from = content.len() - max_bytes;
    while from < content.len() && !content.is_char_boundary(from) {
        from += 1;
    }
    (content[from..].to_string(), true)
}

pub fn parse_containers(output: &str) -> Result<Vec<DockerContainer>> {
    let (ps_section, inspect_section) = match output.split_once(REPORT_MARKER) {
        Some((ps, inspect)) => (Some(ps), inspect),
        None => (None, output),
    };

    let mut inspect_by_id = std::collections::HashMap::new();
    for line in inspect_section.lines() {
        let line = line.trim();
        if !line.starts_with('{') {
            continue;
        }
        let value: Value = serde_json::from_str(line)
            .map_err(|err| CoreError::Command(format!("docker inspect inválido: {err}")))?;
        if let Some(id) = value.get("Id").and_then(Value::as_str) {
            inspect_by_id.insert(short_id(id), value);
        }
    }

    if let Some(ps) = ps_section {
        let mut containers = Vec::new();
        for line in ps.lines() {
            let line = line.trim();
            if !line.starts_with('{') {
                continue;
            }
            let value: Value = serde_json::from_str(line)
                .map_err(|err| CoreError::Command(format!("docker ps inválido: {err}")))?;
            let id = field_str(&value, "ID").unwrap_or_default();
            let inspect = inspect_by_id.get(id);
            containers.push(build_container(&value, inspect, id));
        }
        return Ok(containers);
    }

    let mut containers: Vec<DockerContainer> = inspect_by_id
        .values()
        .map(|inspect| {
            build_container(
                inspect,
                Some(inspect),
                &short_id(field_str(inspect, "Id").unwrap_or_default()),
            )
        })
        .collect();
    containers.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(containers)
}

fn short_id(id: &str) -> String {
    id.chars().take(12).collect()
}

fn field_str<'a>(value: &'a Value, key: &str) -> Option<&'a str> {
    value.get(key).and_then(Value::as_str)
}

fn build_container(primary: &Value, inspect: Option<&Value>, fallback_id: &str) -> DockerContainer {
    let id = field_str(primary, "ID")
        .or_else(|| field_str(primary, "Id"))
        .map(short_id)
        .unwrap_or_else(|| fallback_id.to_string());
    let name = field_str(primary, "Names")
        .or_else(|| field_str(primary, "Name"))
        .unwrap_or_default()
        .trim_start_matches('/')
        .to_string();
    let image = field_str(primary, "Image")
        .or_else(|| primary.pointer("/Config/Image").and_then(Value::as_str))
        .unwrap_or_default()
        .to_string();
    let state = field_str(primary, "State").unwrap_or("unknown").to_string();
    let status = field_str(primary, "Status")
        .map(str::to_string)
        .unwrap_or_else(|| state.clone());

    let ports = match field_str(primary, "Ports") {
        Some(raw) if !raw.is_empty() => raw
            .split(", ")
            .filter(|entry| !entry.is_empty())
            .map(str::to_string)
            .collect(),
        _ => inspect
            .and_then(|value| value.get("NetworkSettings"))
            .and_then(|value| value.get("Ports"))
            .map(ports_from_inspect)
            .unwrap_or_default(),
    };

    let health = inspect
        .and_then(|value| value.pointer("/State/Health/Status"))
        .and_then(Value::as_str)
        .map(str::to_string);
    let exit_code = inspect
        .and_then(|value| value.pointer("/State/ExitCode"))
        .and_then(Value::as_i64)
        .filter(|_| state == "exited" || state == "dead");
    let started_at = inspect
        .and_then(|value| value.pointer("/State/StartedAt"))
        .and_then(Value::as_str)
        .filter(|value| !value.is_empty() && !value.starts_with("0001-"))
        .map(str::to_string);
    let finished_at = inspect
        .and_then(|value| value.pointer("/State/FinishedAt"))
        .and_then(Value::as_str)
        .filter(|value| !value.is_empty() && !value.starts_with("0001-"))
        .map(str::to_string);
    let restart_policy = inspect
        .and_then(|value| value.pointer("/HostConfig/RestartPolicy/Name"))
        .and_then(Value::as_str)
        .map(str::to_string);

    DockerContainer {
        id,
        name,
        image,
        state,
        status,
        health,
        exit_code,
        started_at,
        finished_at,
        ports,
        restart_policy,
    }
}

fn ports_from_inspect(ports: &Value) -> Vec<String> {
    let Some(map) = ports.as_object() else {
        return Vec::new();
    };
    let mut result = Vec::new();
    for (container_port, bindings) in map {
        let Some(bindings) = bindings.as_array() else {
            result.push(container_port.clone());
            continue;
        };
        if bindings.is_empty() {
            result.push(container_port.clone());
            continue;
        }
        for binding in bindings {
            let host_ip = binding.get("HostIp").and_then(Value::as_str).unwrap_or("");
            let host_port = binding
                .get("HostPort")
                .and_then(Value::as_str)
                .unwrap_or("");
            let host = if host_ip.is_empty() {
                host_port.to_string()
            } else {
                format!("{host_ip}:{host_port}")
            };
            result.push(format!("{host}->{container_port}"));
        }
    }
    result.sort();
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_report_with_health_and_ports() {
        let output = "@@PS\n{\"ID\":\"abc123def456\",\"Names\":\"/web\",\"Image\":\"nginx:1\",\"State\":\"running\",\"Status\":\"Up 5 minutes\",\"Ports\":\"0.0.0.0:8080->80/tcp\"}\n@@INSPECT\n{\"Id\":\"abc123def4567890\",\"State\":{\"Status\":\"running\",\"Health\":{\"Status\":\"healthy\"},\"StartedAt\":\"2026-12-30T10:00:00Z\",\"FinishedAt\":\"0001-01-01T00:00:00Z\"},\"HostConfig\":{\"RestartPolicy\":{\"Name\":\"unless-stopped\"}}}\n";

        let containers = parse_containers(output).unwrap();
        assert_eq!(containers.len(), 1);
        let container = &containers[0];
        assert_eq!(container.id, "abc123def456");
        assert_eq!(container.name, "web");
        assert_eq!(container.image, "nginx:1");
        assert_eq!(container.status, "Up 5 minutes");
        assert_eq!(container.health.as_deref(), Some("healthy"));
        assert_eq!(
            container.started_at.as_deref(),
            Some("2026-12-30T10:00:00Z")
        );
        assert_eq!(container.finished_at, None);
        assert_eq!(container.exit_code, None);
        assert_eq!(container.restart_policy.as_deref(), Some("unless-stopped"));
        assert_eq!(container.ports, vec!["0.0.0.0:8080->80/tcp"]);
    }

    #[test]
    fn parses_exited_container_without_healthcheck() {
        let output = "@@PS\n{\"ID\":\"deadbeef0000\",\"Names\":\"/batch\",\"Image\":\"alpine\",\"State\":\"exited\",\"Status\":\"Exited (1) 2 hours ago\",\"Ports\":\"\"}\n@@INSPECT\n{\"Id\":\"deadbeef00000000\",\"State\":{\"Status\":\"exited\",\"ExitCode\":1,\"FinishedAt\":\"2026-12-30T08:00:00Z\"},\"NetworkSettings\":{\"Ports\":{\"80/tcp\":null}}}\n";

        let containers = parse_containers(output).unwrap();
        assert_eq!(containers[0].health, None);
        assert_eq!(containers[0].exit_code, Some(1));
        assert_eq!(
            containers[0].finished_at.as_deref(),
            Some("2026-12-30T08:00:00Z")
        );
        assert_eq!(containers[0].ports, vec!["80/tcp"]);
    }

    #[test]
    fn parses_empty_output_as_no_containers() {
        assert!(parse_containers("\n").unwrap().is_empty());
    }

    #[test]
    fn parses_inspect_only_ndjson() {
        let output = "{\"Id\":\"1122334455667788\",\"Name\":\"/db\",\"Config\":{\"Image\":\"postgres:16\"},\"State\":{\"Status\":\"running\",\"Health\":{\"Status\":\"starting\"}},\"HostConfig\":{\"RestartPolicy\":{\"Name\":\"always\"}},\"NetworkSettings\":{\"Ports\":{\"5432/tcp\":[{\"HostIp\":\"127.0.0.1\",\"HostPort\":\"5432\"}]}}}\n";

        let containers = parse_containers(output).unwrap();
        assert_eq!(containers.len(), 1);
        assert_eq!(containers[0].name, "db");
        assert_eq!(containers[0].image, "postgres:16");
        assert_eq!(containers[0].health.as_deref(), Some("starting"));
        assert_eq!(containers[0].ports, vec!["127.0.0.1:5432->5432/tcp"]);
    }

    #[test]
    fn validates_container_refs() {
        assert!(validate_container_ref("web-1").is_ok());
        assert!(validate_container_ref("abc123def456").is_ok());
        assert!(validate_container_ref("my.app_1").is_ok());
        assert!(validate_container_ref("").is_err());
        assert!(validate_container_ref("-web").is_err());
        assert!(validate_container_ref("web;rm -rf /").is_err());
        assert!(validate_container_ref("web' OR 1=1").is_err());
        assert!(validate_container_ref(&"a".repeat(129)).is_err());
    }

    #[test]
    fn clamps_tail_and_truncates_logs() {
        assert_eq!(clamp_log_tail(None), DEFAULT_LOG_TAIL);
        assert_eq!(clamp_log_tail(Some(0)), 1);
        assert_eq!(clamp_log_tail(Some(9999)), MAX_LOG_TAIL);
        assert_eq!(truncate_logs("abc", 10), ("abc".into(), false));
        assert_eq!(truncate_logs("abcdef", 3), ("def".into(), true));
        assert_eq!(truncate_logs("aébc", 3), ("bc".into(), true));
        assert_eq!(truncate_logs("aébc", 4), ("ébc".into(), true));
    }

    #[test]
    fn parses_docker_actions() {
        assert_eq!(DockerAction::parse("start").unwrap(), DockerAction::Start);
        assert_eq!(DockerAction::parse("stop").unwrap(), DockerAction::Stop);
        assert_eq!(
            DockerAction::parse("restart").unwrap(),
            DockerAction::Restart
        );
        assert_eq!(DockerAction::parse("remove").unwrap(), DockerAction::Remove);
        assert!(DockerAction::parse("rm").is_err());
    }
}
