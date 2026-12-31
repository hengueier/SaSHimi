use std::{
    ffi::OsString,
    fs,
    io::Write,
    path::{Component, Path, PathBuf},
};

use tauri::{AppHandle, Manager};
use uuid::Uuid;

use super::CommandError;

pub(crate) fn resolve_local_path(app: &AppHandle, path: &str) -> Result<PathBuf, CommandError> {
    let home = app.path().home_dir()?;
    let temp = std::env::temp_dir();
    validate_path(&home, &temp, path)
}

fn validate_path(home: &Path, temp: &Path, path: &str) -> Result<PathBuf, CommandError> {
    let trimmed = path.trim();
    if trimmed.is_empty() || trimmed.chars().any(char::is_control) {
        return Err(CommandError::new("caminho local inválido"));
    }
    let expanded = if trimmed == "~" {
        home.to_path_buf()
    } else if let Some(rest) = trimmed.strip_prefix("~/") {
        home.join(rest)
    } else {
        PathBuf::from(trimmed)
    };
    if !expanded.is_absolute()
        || expanded
            .components()
            .any(|component| matches!(component, Component::ParentDir | Component::Prefix(_)))
    {
        return Err(CommandError::new("caminho local inválido"));
    }
    let home = canonical(home)?;
    let temp = canonical(temp)?;
    let mut existing = expanded.as_path();
    let mut suffix: Vec<OsString> = Vec::new();
    while !existing.exists() {
        let Some(parent) = existing.parent() else {
            return Err(CommandError::new("caminho local inválido"));
        };
        if let Some(name) = existing.file_name() {
            suffix.push(name.to_os_string());
        }
        existing = parent;
    }
    let mut result = canonical(existing)?;
    if !result.starts_with(&home) && !result.starts_with(&temp) {
        return Err(CommandError::new("caminho fora do diretório permitido"));
    }
    for name in suffix.iter().rev() {
        let next = result.join(name);
        if is_symlink(&next) {
            return Err(CommandError::new("caminho local inválido"));
        }
        result = next;
    }
    if result == home || result == temp {
        return Err(CommandError::new("caminho local inválido"));
    }
    Ok(result)
}

pub(crate) fn write_private_file(path: &Path, content: &str) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let temp = path.with_file_name(format!(".{}.sashimi-tmp", Uuid::new_v4()));
    let result = (|| -> std::io::Result<()> {
        let mut options = fs::OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let mut file = options.open(&temp)?;
        file.write_all(content.as_bytes())?;
        file.flush()?;
        drop(file);
        fs::rename(&temp, path)
    })();
    if result.is_err() {
        let _ = fs::remove_file(&temp);
    }
    result
}

fn canonical(path: &Path) -> Result<PathBuf, CommandError> {
    fs::canonicalize(path)
        .map_err(|err| CommandError::new(format!("caminho local inválido: {err}")))
}

fn is_symlink(path: &Path) -> bool {
    fs::symlink_metadata(path)
        .map(|metadata| metadata.file_type().is_symlink())
        .unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_home_and_new_files() {
        let root = std::env::temp_dir().join(format!("sashimi-local-{}", Uuid::new_v4()));
        let home = root.join("home");
        let temp = root.join("temp");
        fs::create_dir_all(&home).unwrap();
        fs::create_dir_all(&temp).unwrap();

        assert_eq!(
            validate_path(&home, &temp, "~/docs/new.txt").unwrap(),
            home.join("docs/new.txt")
        );
        assert_eq!(
            validate_path(&home, &temp, &format!("{}/file.txt", home.display())).unwrap(),
            home.join("file.txt")
        );
        assert!(validate_path(&home, &temp, "/etc/passwd").is_err());
        assert!(validate_path(&home, &temp, "~/../escape").is_err());
        assert!(validate_path(&home, &temp, "relative.txt").is_err());
        assert!(validate_path(&home, &temp, "~/bad\nfile").is_err());

        fs::remove_dir_all(root).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn rejects_symlink_escape() {
        use std::os::unix::fs::symlink;

        let root = std::env::temp_dir().join(format!("sashimi-local-{}", Uuid::new_v4()));
        let home = root.join("home");
        let temp = root.join("temp");
        fs::create_dir_all(&home).unwrap();
        fs::create_dir_all(&temp).unwrap();
        symlink("/etc", home.join("link")).unwrap();

        assert!(validate_path(&home, &temp, "~/link/passwd").is_err());
        assert!(validate_path(&home, &temp, "~/link/new.txt").is_err());

        fs::remove_dir_all(root).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn writes_private_file_with_exclusive_permissions() {
        use std::os::unix::fs::PermissionsExt;

        let root = std::env::temp_dir().join(format!("sashimi-local-{}", Uuid::new_v4()));
        let target = root.join("nested/config");
        write_private_file(&target, "secret config").unwrap();

        assert_eq!(fs::read_to_string(&target).unwrap(), "secret config");
        assert_eq!(
            fs::metadata(&target).unwrap().permissions().mode() & 0o777,
            0o600
        );

        fs::remove_dir_all(root).unwrap();
    }
}
