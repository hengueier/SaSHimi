use crate::error::{CoreError, Result};

pub const CATALOG: &[&str] = &["sudo", "docker", "nginx", "adm", "apt", "backup", "deploy"];

pub const DEFAULT_DURATION_MINUTES: u32 = 60;
pub const MAX_DURATION_MINUTES: u32 = 43_200;

pub fn is_valid_permission(permission: &str) -> bool {
    CATALOG.contains(&permission)
}

fn validate_user_and_permission(user: &str, permission: &str) -> Result<()> {
    if !crate::system_users::is_valid_username(user) {
        return Err(CoreError::Validation("nome de usuário inválido".into()));
    }
    if !is_valid_permission(permission) {
        return Err(CoreError::Validation(format!(
            "unknown permission: {permission}"
        )));
    }
    Ok(())
}

pub fn validate_duration(minutes: u32) -> Result<()> {
    if (1..=MAX_DURATION_MINUTES).contains(&minutes) {
        Ok(())
    } else {
        Err(CoreError::Validation(format!(
            "duration must be between 1 and {MAX_DURATION_MINUTES} minutes"
        )))
    }
}

pub fn grant_script(user: &str, permission: &str) -> Result<String> {
    validate_user_and_permission(user, permission)?;
    let group = match permission {
        "sudo" | "docker" | "adm" | "backup" | "deploy" => Some(match permission {
            "sudo" => "sudo",
            "docker" => "docker",
            "adm" => "adm",
            "backup" => "backup",
            _ => "www-data",
        }),
        _ => None,
    };

    if let Some(group) = group {
        let timestamp_cleanup = if permission == "sudo" {
            "rm -f /run/sudo/ts/\"$user\" || true\n"
        } else {
            ""
        };
        return Ok(format!(
            "set -e\nuser='{user}'\ngetent group {group} >/dev/null\n/usr/bin/gpasswd -a \"$user\" {group}\n{timestamp_cleanup}"
        ));
    }

    let rule = match permission {
        "nginx" => "$user ALL=(root) NOPASSWD: /usr/sbin/nginx -t, /bin/systemctl reload nginx",
        "apt" => "$user ALL=(root) NOPASSWD: /usr/bin/apt-get update, /usr/bin/apt-get upgrade, /usr/bin/apt-get install",
        _ => return Err(CoreError::Validation(format!("unknown permission: {permission}"))),
    };

    if permission == "nginx" {
        return Ok(format!(
            r#"set -e
user='{user}'
for dir in /etc/nginx/sites-available /etc/nginx/sites-enabled /etc/nginx/conf.d; do
  [ -d "$dir" ] || continue
  setfacl -m "u:$user:rwX" "$dir"
  find "$dir" -maxdepth 1 -type f -exec setfacl -m "u:$user:rw" {{}} +
  for link in "$dir"/*; do
    [ -L "$link" ] && setfacl -m "u:$user:rw" "$link" || true
  done
done
tmp="/etc/sudoers.d/.sashimi-nginx-$user.tmp"
target="/etc/sudoers.d/sashimi-nginx-$user"
printf '{rule}\n' > "$tmp"
chmod 440 "$tmp"
if /usr/sbin/visudo -cf "$tmp" >/dev/null 2>&1; then
  mv -f "$tmp" "$target"
else
  rm -f "$tmp"
  exit 1
fi
"#
        ));
    }

    Ok(format!(
        r#"set -e
user='{user}'
tmp="/etc/sudoers.d/.sashimi-{permission}-$user.tmp"
target="/etc/sudoers.d/sashimi-{permission}-$user"
printf '{rule}\n' > "$tmp"
chmod 440 "$tmp"
if /usr/sbin/visudo -cf "$tmp" >/dev/null 2>&1; then
  mv -f "$tmp" "$target"
else
  rm -f "$tmp"
  exit 1
fi
"#
    ))
}

pub fn revoke_script(user: &str, permission: &str) -> Result<String> {
    validate_user_and_permission(user, permission)?;
    let group = match permission {
        "sudo" | "docker" | "adm" | "backup" | "deploy" => Some(match permission {
            "sudo" => "sudo",
            "docker" => "docker",
            "adm" => "adm",
            "backup" => "backup",
            _ => "www-data",
        }),
        _ => None,
    };

    if let Some(group) = group {
        let timestamp_cleanup = if permission == "sudo" {
            "rm -f /run/sudo/ts/\"$user\" || true\n"
        } else {
            ""
        };
        return Ok(format!(
            "set -e\nuser='{user}'\n/usr/bin/gpasswd -d \"$user\" {group} >/dev/null 2>&1 || true\n{timestamp_cleanup}"
        ));
    }

    if permission == "nginx" {
        return Ok(format!(
            r#"set -e
user='{user}'
for dir in /etc/nginx/sites-available /etc/nginx/sites-enabled /etc/nginx/conf.d; do
  [ -d "$dir" ] || continue
  setfacl -x "u:$user" "$dir" 2>/dev/null || true
  find "$dir" -maxdepth 1 -type f -exec setfacl -x "u:$user" {{}} + 2>/dev/null || true
  for link in "$dir"/*; do
    [ -L "$link" ] && setfacl -x "u:$user" "$link" 2>/dev/null || true
  done
done
rm -f "/etc/sudoers.d/sashimi-nginx-$user" "/etc/sudoers.d/.sashimi-nginx-$user.tmp"
"#
        ));
    }

    if permission == "apt" {
        return Ok(format!(
            "set -e\nuser='{user}'\nrm -f \"/etc/sudoers.d/sashimi-apt-$user\" \"/etc/sudoers.d/.sashimi-apt-$user.tmp\"\n"
        ));
    }

    Err(CoreError::Validation(format!(
        "unknown permission: {permission}"
    )))
}

pub fn temporary_grant_script(user: &str, permission: &str, minutes: u32) -> Result<String> {
    let grant = grant_script(user, permission)?;
    let revoke = revoke_script(user, permission)?;
    let unit_base = revoke_unit_base(user, permission);
    let revoke_path = format!("/var/lib/sashimi/{unit_base}.sh");

    Ok(format!(
        r#"set -e
install -d -m 700 /var/lib/sashimi
cat > '{revoke_path}' <<'REVOKE_EOF'
{revoke}
REVOKE_EOF
chmod 700 '{revoke_path}'
{grant}
expiry=$(date -d '+{minutes} minutes' '+%Y-%m-%d %H:%M:%S')
cat > "/etc/systemd/system/{unit_base}.service" <<EOF
[Unit]
Description=SaSHimi: revoke {permission} for {user}

[Service]
Type=oneshot
ExecStart=/bin/bash '{revoke_path}'
EOF
cat > "/etc/systemd/system/{unit_base}.timer" <<EOF
[Unit]
Description=SaSHimi: {permission} expiry for {user}

[Timer]
OnCalendar=$expiry
Persistent=true
Unit={unit_base}.service

[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable "{unit_base}.timer"
systemctl restart "{unit_base}.timer"
"#
    ))
}

pub fn revoke_unit_base(user: &str, permission: &str) -> String {
    format!("sashimi-revoke-{permission}-{user}")
}

pub fn revoke_all_script(user: &str) -> String {
    if !crate::system_users::is_valid_username(user) {
        return String::new();
    }
    let mut script = format!(
        "set -e\nuser='{user}'\nfor timer in /etc/systemd/system/sashimi-revoke-*-\"$user\".timer; do\n  [ -f \"$timer\" ] || continue\n  unit=$(basename \"$timer\")\n  systemctl disable --now \"$unit\" >/dev/null 2>&1 || true\n  rm -f \"/etc/systemd/system/${{unit%.timer}}.service\" \"$timer\"\ndone\nrm -f /var/lib/sashimi/sashimi-revoke-*-\"$user\".sh\nrm -f /run/sudo/ts/\"$user\" || true\n"
    );
    for permission in CATALOG {
        if let Ok(revoke) = revoke_script(user, permission) {
            script.push_str(&revoke);
            script.push('\n');
        }
    }
    script.push_str("systemctl daemon-reload\n");
    script
}

pub fn scan_script() -> &'static str {
    r###"set -e
install -d -m 700 /var/lib/sashimi/client-keys
for home in /home/*; do
  [ -d "$home" ] || continue
  user=$(basename "$home")
  lock="$home/.sashimi-lockfile"
  local_key="$home/.sashimi-client.key"
  key="/var/lib/sashimi/client-keys/$user.key"
  if [ -f "$local_key" ] && [ ! -f "$key" ]; then
    cp "$local_key" "$key"
    chmod 600 "$key"
  fi
  echo "##USER $user"
  echo "GROUPS=$(id -nG "$user" 2>/dev/null || true)"
  if [ -f "$lock" ]; then
    echo "LOCK=$(base64 -w0 "$lock")"
  fi
  if [ -f "$key" ]; then
    echo "KEY=$(cat "$key")"
  fi
done
"###
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_catalog_and_duration() {
        assert!(is_valid_permission("sudo"));
        assert!(is_valid_permission("nginx"));
        assert!(!is_valid_permission("root"));
        assert!(validate_duration(60).is_ok());
        assert!(validate_duration(0).is_err());
        assert!(validate_duration(MAX_DURATION_MINUTES + 1).is_err());
    }

    #[test]
    fn builds_group_grants_and_revokes() {
        let grant = grant_script("web", "docker").unwrap();
        assert!(grant.contains("gpasswd -a \"$user\" docker"));
        let revoke = revoke_script("web", "docker").unwrap();
        assert!(revoke.contains("gpasswd -d \"$user\" docker"));
    }

    #[test]
    fn rejects_invalid_user_and_permission() {
        assert!(grant_script("bad user", "docker").is_err());
        assert!(grant_script("../evil", "docker").is_err());
        assert!(grant_script("web", "root").is_err());
        assert!(revoke_script("web", "root").is_err());
        assert!(revoke_all_script("../evil").is_empty());
    }

    #[test]
    fn nginx_grant_validates_sudoers_before_install() {
        let script = grant_script("web", "nginx").unwrap();
        assert!(script.contains("setfacl -m \"u:$user:rwX\""));
        assert!(script.contains("visudo -cf \"$tmp\""));
        assert!(script.contains("/usr/sbin/nginx -t"));
    }

    #[test]
    fn temporary_grant_uses_persistent_timer() {
        let script = temporary_grant_script("web", "sudo", 60).unwrap();
        assert!(script.contains("sashimi-revoke-sudo-web.service"));
        assert!(script.contains("Persistent=true"));
        assert!(script.contains("date -d '+60 minutes'"));
    }

    #[test]
    fn revoke_all_covers_catalog() {
        let script = revoke_all_script("web");
        assert!(script.contains("sashimi-revoke-*-\"$user\".timer"));
        assert!(script.contains("gpasswd -d \"$user\" sudo"));
        assert!(script.contains("sashimi-nginx-$user"));
    }
}
