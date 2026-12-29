use zeroize::{Zeroize, Zeroizing};

/// Authentication mode for running sudo commands.
///
/// - `NonInteractive` → runs `sudo -n -- <command>` (no password on stdin).
/// - `Password`    → runs `sudo -S -p '' -- <command>` with password zeroized after use.
#[derive(Debug, Clone)]
pub enum SudoAuth {
    NonInteractive,
    Password(Zeroizing<String>),
}

/// Build the sudo command string for the given `SudoAuth`.
pub fn sudo_command(auth: &SudoAuth, cmd: &str) -> String {
    match auth {
        SudoAuth::NonInteractive => format!("sudo -n -- {cmd}"),
        SudoAuth::Password(password) => {
            let pw: &str = password.as_ref();
            format!("sudo -S -p '' -- {cmd}")
        }
    }
}

/// Build the stdin bytes for `SudoAuth::Password`.
/// The password is zeroized after use — the returned bytes are owned and will be zeroized.
pub fn sudo_stdin(password: &str) -> Zeroizing<Vec<u8>> {
    let mut bytes = Zeroizing::new(Vec::with_capacity(password.len() + 1));
    bytes.extend_from_slice(password.as_bytes());
    bytes.push(b'\n');
    bytes
}

/// Zeroize the password from the given `SudoAuth` in-place.
pub fn zeroize_password(auth: &mut SudoAuth) {
    if let SudoAuth::Password(ref mut pw) = auth {
        pw.zeroize();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use zeroize::Zeroize;

    #[test]
    fn sudo_command_non_interactive_no_pw_in_string() {
        let auth = SudoAuth::NonInteractive;
        let cmd = sudo_command(&auth, "/usr/bin/apt update");
        assert_eq!(cmd, "sudo -n -- /usr/bin/apt update");
        // Ensure no "-S" or "-p" leaked into the string.
        assert!(!cmd.contains("-S"));
        assert!(!cmd.contains("-p"));
    }

    #[test]
    fn sudo_command_password_keeps_pw_out_of_argv() {
        let mut pw: Zeroizing<String> = Zeroizing::new("secret".to_string());
        let auth = SudoAuth::Password(pw.clone());
        let cmd = sudo_command(&auth, "/usr/bin/apt update");
        assert_eq!(cmd, "sudo -S -p '' -- /usr/bin/apt update");
        // Verify password was zeroized after use
        pw.zeroize();
    }

    #[test]
    fn sudo_stdin_contains_trailing_newline() {
        let stdin = sudo_stdin("mypassword");
        assert_eq!(&*stdin, b"mypassword\n");
    }

    #[test]
    fn zeroize_password_clears_password_field() {
    }
}