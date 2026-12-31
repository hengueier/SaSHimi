use base64::prelude::{Engine as _, BASE64_STANDARD};
use hmac::{Hmac, KeyInit, Mac};
use serde::{Deserialize, Serialize};
use sha2::Sha256;

use crate::error::{CoreError, Result};

pub const LOCKFILE_NAME: &str = ".sashimi-lockfile";
pub const CLIENT_KEY_NAME: &str = ".sashimi-client.key";
pub const REQUEST_KIND: &str = "request";
pub const RECEIPT_KIND: &str = "receipt";
pub const STATUS_GRANTED: &str = "granted";
pub const STATUS_AUTO_GRANTED: &str = "auto_granted";
pub const STATUS_DENIED: &str = "denied";

type HmacSha256 = Hmac<Sha256>;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LockfilePayload {
    pub v: u32,
    pub user: String,
    pub kind: String,
    pub permission: String,
    pub duration_minutes: Option<u32>,
    pub message: String,
    pub status: Option<String>,
    pub created_at: i64,
    pub nonce: String,
    pub expires_at: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Lockfile {
    pub payload: LockfilePayload,
    pub sig: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PendingPermissionRequest {
    pub host_id: String,
    pub username: String,
    pub permission: String,
    pub duration_minutes: u32,
    pub message: String,
    pub created_at: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TemporaryGrant {
    pub host_id: String,
    pub username: String,
    pub permission: String,
    pub expires_at: i64,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ScannedHome {
    pub user: String,
    pub groups: Vec<String>,
    pub lockfile: Option<String>,
    pub key: Option<String>,
}

pub fn generate_client_key() -> String {
    let mut bytes = [0u8; 32];
    bytes[..16].copy_from_slice(uuid::Uuid::new_v4().as_bytes());
    bytes[16..].copy_from_slice(uuid::Uuid::new_v4().as_bytes());
    hex::encode(bytes)
}

pub fn sign_payload(payload: &LockfilePayload, key_hex: &str) -> Result<String> {
    let key =
        hex::decode(key_hex).map_err(|_| CoreError::Validation("invalid client key".into()))?;
    let mut mac = HmacSha256::new_from_slice(&key)
        .map_err(|_| CoreError::Validation("invalid client key length".into()))?;
    let bytes = serde_json::to_vec(payload)?;
    mac.update(&bytes);
    Ok(hex::encode(mac.finalize().into_bytes()))
}

pub fn encode_lockfile(payload: &LockfilePayload, key_hex: &str) -> Result<String> {
    let sig = sign_payload(payload, key_hex)?;
    let json = serde_json::to_string(payload)?;
    Ok(format!("sig={sig}\npayload={json}\n"))
}

pub fn decode_and_verify(content: &str, key_hex: &str) -> Result<Lockfile> {
    let mut sig = None;
    let mut payload_json = None;
    for line in content.lines() {
        if let Some(value) = line.strip_prefix("sig=") {
            sig = Some(value.trim().to_string());
        } else if let Some(value) = line.strip_prefix("payload=") {
            payload_json = Some(value.to_string());
        }
    }
    let sig = sig.ok_or_else(|| CoreError::Validation("lockfile signature missing".into()))?;
    let payload_json =
        payload_json.ok_or_else(|| CoreError::Validation("lockfile payload missing".into()))?;
    let payload: LockfilePayload = serde_json::from_str(&payload_json)?;
    let actual =
        hex::decode(&sig).map_err(|_| CoreError::Validation("invalid signature".into()))?;
    let mut mac = HmacSha256::new_from_slice(
        &hex::decode(key_hex).map_err(|_| CoreError::Validation("invalid client key".into()))?,
    )
    .map_err(|_| CoreError::Validation("invalid client key length".into()))?;
    mac.update(payload_json.as_bytes());
    mac.verify_slice(&actual)
        .map_err(|_| CoreError::Validation("lockfile signature mismatch".into()))?;
    Ok(Lockfile { payload, sig })
}

pub fn parse_scan_report(output: &str) -> Vec<ScannedHome> {
    let mut homes: Vec<ScannedHome> = Vec::new();
    for line in output.lines() {
        let line = line.trim();
        if let Some(user) = line.strip_prefix("##USER ") {
            homes.push(ScannedHome {
                user: user.trim().to_string(),
                ..ScannedHome::default()
            });
        } else if let Some(current) = homes.last_mut() {
            if let Some(groups) = line.strip_prefix("GROUPS=") {
                current.groups = groups.split_whitespace().map(str::to_string).collect();
            } else if let Some(encoded) = line.strip_prefix("LOCK=") {
                current.lockfile = BASE64_STANDARD
                    .decode(encoded.trim())
                    .ok()
                    .and_then(|bytes| String::from_utf8(bytes).ok());
            } else if let Some(key) = line.strip_prefix("KEY=") {
                current.key = Some(key.trim().to_string());
            }
        }
    }
    homes
}

#[cfg(test)]
mod tests {
    use super::*;

    fn payload() -> LockfilePayload {
        LockfilePayload {
            v: 1,
            user: "web".into(),
            kind: REQUEST_KIND.into(),
            permission: "sudo".into(),
            duration_minutes: Some(60),
            message: "preciso reiniciar um serviço".into(),
            status: None,
            created_at: 1_700_000_000,
            nonce: "abc".into(),
            expires_at: None,
        }
    }

    #[test]
    fn signs_and_verifies_lockfile() {
        let key = generate_client_key();
        assert_eq!(key.len(), 64);
        let content = encode_lockfile(&payload(), &key).unwrap();
        let decoded = decode_and_verify(&content, &key).unwrap();
        assert_eq!(decoded.payload, payload());
    }

    #[test]
    fn detects_manual_tampering() {
        let key = generate_client_key();
        let content = encode_lockfile(&payload(), &key).unwrap();
        let tampered = content.replace("\"sudo\"", "\"docker\"");
        assert!(decode_and_verify(&tampered, &key).is_err());
        assert!(decode_and_verify(&content, &generate_client_key()).is_err());
    }

    #[test]
    fn parses_scan_report() {
        let key = generate_client_key();
        let lock = encode_lockfile(&payload(), &key).unwrap();
        let encoded = BASE64_STANDARD.encode(&lock);
        let report = format!(
            "##USER web\nGROUPS=web docker trust\nLOCK={encoded}\nKEY={key}\n##USER ops\nGROUPS=ops sudo\n"
        );
        let homes = parse_scan_report(&report);
        assert_eq!(homes.len(), 2);
        assert_eq!(homes[0].user, "web");
        assert_eq!(homes[0].groups, vec!["web", "docker", "trust"]);
        assert_eq!(homes[0].key.as_deref(), Some(key.as_str()));
        assert_eq!(
            decode_and_verify(homes[0].lockfile.as_deref().unwrap(), &key)
                .unwrap()
                .payload,
            payload()
        );
        assert!(homes[1].lockfile.is_none());
    }
}
