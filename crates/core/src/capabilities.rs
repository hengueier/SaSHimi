use serde::{Deserialize, Serialize};

use crate::error::{CoreError, Result};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SudoCapability {
    #[default]
    None,
    Password,
    Nopasswd,
    Temporary,
}

impl SudoCapability {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::None => "none",
            Self::Password => "password",
            Self::Nopasswd => "nopasswd",
            Self::Temporary => "temporary",
        }
    }

    pub fn parse(value: &str) -> Result<Self> {
        match value {
            "none" => Ok(Self::None),
            "password" => Ok(Self::Password),
            "nopasswd" => Ok(Self::Nopasswd),
            "temporary" => Ok(Self::Temporary),
            other => Err(CoreError::Validation(format!(
                "unknown sudo capability: {other}"
            ))),
        }
    }

    pub fn is_admin(self) -> bool {
        !matches!(self, Self::None)
    }

    pub fn is_permanent_admin(self) -> bool {
        matches!(self, Self::Password | Self::Nopasswd)
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct HostCapabilities {
    pub sudo: SudoCapability,
    pub docker_cli: bool,
    pub docker_direct: bool,
    pub checked_at: i64,
}

impl HostCapabilities {
    pub fn can_manage_containers(&self) -> bool {
        self.docker_cli && (self.docker_direct || self.sudo.is_admin())
    }

    pub fn is_fresh(&self, now: i64, ttl_secs: i64) -> bool {
        self.checked_at > 0 && now.saturating_sub(self.checked_at) < ttl_secs
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct ProbeResult {
    pub sudo_nopasswd: bool,
    pub in_sudo_group: bool,
    pub docker_cli: bool,
    pub docker_direct: bool,
}

pub const PROBE_SCRIPT: &str = r###"
echo "##ID"
id -nG 2>/dev/null || true
echo "##SUDO"
if sudo -n -v >/dev/null 2>&1; then
  echo "SUDO_NOPASSWD"
else
  echo "SUDO_PASSWORD_OR_NONE"
fi
echo "##DOCKER"
if command -v docker >/dev/null 2>&1; then
  echo "DOCKER_CLI"
  if docker info >/dev/null 2>&1; then
    echo "DOCKER_DIRECT"
  fi
fi
"###;

pub const SUDO_LIST_SCRIPT: &str = "sudo -S -l -p '' 2>&1";

pub fn parse_probe(output: &str) -> ProbeResult {
    let mut section = "";
    let mut result = ProbeResult::default();
    for line in output.lines() {
        let line = line.trim();
        match line {
            "##ID" => section = "id",
            "##SUDO" => section = "sudo",
            "##DOCKER" => section = "docker",
            "SUDO_NOPASSWD" if section == "sudo" => result.sudo_nopasswd = true,
            "DOCKER_CLI" if section == "docker" => result.docker_cli = true,
            "DOCKER_DIRECT" if section == "docker" => {
                result.docker_cli = true;
                result.docker_direct = true;
            }
            _ if section == "id"
                && line
                    .split_whitespace()
                    .any(|group| group == "sudo" || group == "wheel") =>
            {
                result.in_sudo_group = true;
            }
            _ => {}
        }
    }
    result
}

pub fn parse_sudo_listing(_output: &str, exit_code: Option<u32>) -> bool {
    exit_code == Some(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_probe_output() {
        let output = "##ID\nhengueier adm sudo docker\n##SUDO\nSUDO_NOPASSWD\n##DOCKER\nDOCKER_CLI\nDOCKER_DIRECT\n";
        assert_eq!(
            parse_probe(output),
            ProbeResult {
                sudo_nopasswd: true,
                in_sudo_group: true,
                docker_cli: true,
                docker_direct: true,
            }
        );
    }

    #[test]
    fn parses_restricted_user_probe() {
        let output = "##ID\nweb users\n##SUDO\nSUDO_PASSWORD_OR_NONE\n";
        assert_eq!(
            parse_probe(output),
            ProbeResult {
                sudo_nopasswd: false,
                in_sudo_group: false,
                docker_cli: false,
                docker_direct: false,
            }
        );
    }

    #[test]
    fn parses_sudo_listing_only_on_success() {
        assert!(parse_sudo_listing(
            "O usuário debian pode executar os seguintes comandos:",
            Some(0)
        ));
        assert!(!parse_sudo_listing(
            "User web is not allowed to run sudo on host.",
            Some(1)
        ));
        assert!(!parse_sudo_listing("", None));
    }

    #[test]
    fn derives_container_access() {
        let admin = HostCapabilities {
            sudo: SudoCapability::Nopasswd,
            docker_cli: true,
            docker_direct: false,
            checked_at: 100,
        };
        assert!(admin.can_manage_containers());
        assert!(!HostCapabilities {
            docker_cli: true,
            ..HostCapabilities::default()
        }
        .can_manage_containers());
        assert!(!HostCapabilities {
            docker_direct: true,
            docker_cli: false,
            ..HostCapabilities::default()
        }
        .can_manage_containers());
    }

    #[test]
    fn checks_freshness() {
        let caps = HostCapabilities {
            checked_at: 1000,
            ..HostCapabilities::default()
        };
        assert!(caps.is_fresh(1200, 600));
        assert!(!caps.is_fresh(1700, 600));
        assert!(!HostCapabilities::default().is_fresh(10, 600));
    }
}
