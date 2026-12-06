//! Remote URL → [`RemoteRepository`]: which host, namespace and repository a
//! git remote points at.
//!
//! Every form git accepts for a network remote is handled — `https://`,
//! `http://`, `ssh://`, `git://` and the scp-like `user@host:path` — with
//! credentials stripped, `.git` and trailing slashes dropped, every namespace
//! level kept (`group/sub/group/repo`), and SSH host aliases resolved through
//! the user's SSH config. Local paths are never remotes: a Windows drive path
//! (`C:/work/repo`, `C:\work\repo`) looks scp-like and must not parse as host
//! `c`.
//!
//! An HTTP(S) port is part of the host's identity (a web server on `:8443` is
//! a different instance); an SSH port is not (it names the SSH daemon of the
//! same instance), so `ssh://git@host:2222/g/r` and `https://host/g/r` agree.

use super::model::RemoteRepository;

/// The pieces of a parsed remote URL before alias resolution.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedRemote {
    /// Lowercased host, with an HTTP(S) non-default port appended.
    pub host: String,
    /// The repository path, without leading/trailing slashes or `.git`.
    pub path: String,
    /// Reached over SSH (`ssh://` or scp-like), so the host may be an alias.
    pub ssh: bool,
}

/// Parse a remote URL. `None` for anything that is not a network remote with
/// at least `namespace/name`. Pure.
pub fn parse_remote_url(url: &str) -> Option<ParsedRemote> {
    let url = url.trim();
    if url.is_empty() {
        return None;
    }
    if let Some((scheme, rest)) = url.split_once("://") {
        let scheme = scheme.to_ascii_lowercase();
        let ssh = match scheme.as_str() {
            "https" | "http" => false,
            "ssh" | "git+ssh" | "ssh+git" => true,
            "git" => false,
            _ => return None, // file://, ext:: and friends are not remotes
        };
        let (authority, path) = rest.split_once('/').unwrap_or((rest, ""));
        // Strip `user[:password]@`. The password is a credential; it never
        // leaves this function.
        let host_port = authority.rsplit_once('@').map_or(authority, |(_, h)| h);
        let (host, port) = split_port(host_port);
        if host.is_empty() {
            return None;
        }
        let host = host.to_ascii_lowercase();
        let host = match (scheme.as_str(), port) {
            ("https", Some(p)) if p != "443" => format!("{host}:{p}"),
            ("http", Some(p)) if p != "80" => format!("{host}:{p}"),
            _ => host,
        };
        let path = clean_path(path)?;
        return Some(ParsedRemote { host, path, ssh });
    }
    // scp-like: `[user@]host:path`. A drive letter (`C:/x`, `C:\x`) or anything
    // with a path separator before the colon is a local path.
    let (before, after) = url.split_once(':')?;
    if before.contains('/') || before.contains('\\') || after.starts_with('\\') {
        return None;
    }
    let host = before.rsplit_once('@').map_or(before, |(_, h)| h);
    if host.len() == 1 && host.chars().all(|c| c.is_ascii_alphabetic()) {
        return None; // a Windows drive letter
    }
    if host.is_empty() {
        return None;
    }
    let path = clean_path(after)?;
    Some(ParsedRemote {
        host: host.to_ascii_lowercase(),
        path,
        ssh: true,
    })
}

/// `host:port` → (`host`, `Some(port)`), bracketed IPv6 kept whole.
fn split_port(host_port: &str) -> (&str, Option<&str>) {
    if host_port.starts_with('[') {
        return match host_port.find(']') {
            Some(end) => {
                let port = host_port[end + 1..].strip_prefix(':');
                (&host_port[..=end], port.filter(|p| !p.is_empty()))
            }
            None => (host_port, None),
        };
    }
    match host_port.rsplit_once(':') {
        Some((h, p)) if !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit()) => (h, Some(p)),
        _ => (host_port, None),
    }
}

/// Trim slashes and a `.git` suffix; require at least `namespace/name`.
fn clean_path(path: &str) -> Option<String> {
    let path = path.trim().trim_matches('/');
    let path = path
        .strip_suffix(".git")
        .unwrap_or(path)
        .trim_end_matches('/');
    let segments: Vec<&str> = path.split('/').collect();
    if segments.len() < 2
        || segments
            .iter()
            .any(|s| s.is_empty() || *s == "." || *s == "..")
    {
        return None;
    }
    Some(segments.join("/"))
}

/// Resolve an SSH host alias from an OpenSSH config text: the `HostName` of
/// the first `Host` block whose patterns name `alias` literally (wildcard
/// blocks are skipped — they configure many hosts and rename none). `None`
/// when the alias is not renamed. Pure.
pub fn resolve_ssh_alias(alias: &str, config: &str) -> Option<String> {
    let mut in_block = false;
    for raw in config.lines() {
        let line = raw.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let (key, value) = match line.split_once(|c: char| c.is_whitespace() || c == '=') {
            Some((k, v)) => (
                k,
                v.trim_start_matches(|c: char| c.is_whitespace() || c == '='),
            ),
            None => continue,
        };
        let key = key.to_ascii_lowercase();
        if key == "host" {
            in_block = value
                .split_whitespace()
                .any(|p| !p.contains(['*', '?', '!']) && p.eq_ignore_ascii_case(alias));
        } else if key == "match" {
            in_block = false;
        } else if in_block && key == "hostname" {
            let name = value.trim().trim_matches('"').to_ascii_lowercase();
            return (!name.is_empty() && !name.contains('%')).then_some(name);
        }
    }
    None
}

/// Build the neutral identity for a parsed remote whose host is final. The
/// web page is always HTTPS on the web host (an SSH remote's port dropped).
pub fn identity(host: &str, path: &str) -> RemoteRepository {
    let (namespace, name) = path.rsplit_once('/').unwrap_or(("", path));
    RemoteRepository {
        host: host.to_string(),
        namespace: namespace.to_string(),
        name: name.to_string(),
        full_path: path.to_string(),
        web_url: format!("https://{host}/{path}"),
    }
}

/// Parse `url` into a [`RemoteRepository`], resolving an SSH alias through
/// `ssh_config` (the text of `~/.ssh/config`, when there is one). Pure.
pub fn repository_from_url(url: &str, ssh_config: Option<&str>) -> Option<RemoteRepository> {
    let parsed = parse_remote_url(url)?;
    let host = if parsed.ssh {
        ssh_config
            .and_then(|cfg| resolve_ssh_alias(&parsed.host, cfg))
            .unwrap_or(parsed.host)
    } else {
        parsed.host
    };
    Some(identity(&host, &parsed.path))
}

/// The user's OpenSSH client config, read (never written) so an alias like
/// `work-gitlab` maps to the host it stands for. `None` when there is none.
pub fn read_ssh_config() -> Option<String> {
    let home = uxnan_workspace_engine::agent_hooks::home_dir()?;
    std::fs::read_to_string(home.join(".ssh").join("config")).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// (remote URL, expected host, expected path) — every shape git accepts,
    /// and the ones that broke other tools: Windows drive paths, ports,
    /// credentials, subgroups.
    #[test]
    fn parses_every_remote_shape() {
        let cases: &[(&str, Option<(&str, &str)>)] = &[
            (
                "https://github.com/owner/repo.git",
                Some(("github.com", "owner/repo")),
            ),
            (
                "https://github.com/owner/repo",
                Some(("github.com", "owner/repo")),
            ),
            (
                "https://github.com/owner/repo/",
                Some(("github.com", "owner/repo")),
            ),
            (
                "https://GitHub.com/Owner/Repo.git",
                Some(("github.com", "Owner/Repo")),
            ),
            (
                "https://user:secret@gitlab.com/group/repo.git",
                Some(("gitlab.com", "group/repo")),
            ),
            (
                "https://oauth2@gitlab.com/group/repo.git",
                Some(("gitlab.com", "group/repo")),
            ),
            (
                "git@github.com:owner/repo.git",
                Some(("github.com", "owner/repo")),
            ),
            ("github.com:owner/repo", Some(("github.com", "owner/repo"))),
            (
                "git@gitlab.com:group/sub/deeper/repo.git",
                Some(("gitlab.com", "group/sub/deeper/repo")),
            ),
            (
                "ssh://git@gitlab.com/group/sub/repo.git",
                Some(("gitlab.com", "group/sub/repo")),
            ),
            // An SSH port names the daemon, not the instance.
            (
                "ssh://git@git.example.com:2222/team/app.git",
                Some(("git.example.com", "team/app")),
            ),
            // An HTTP(S) port is part of the instance.
            (
                "https://git.example.com:8443/team/app.git",
                Some(("git.example.com:8443", "team/app")),
            ),
            (
                "https://git.example.com:443/team/app.git",
                Some(("git.example.com", "team/app")),
            ),
            (
                "http://git.example.com:8080/team/app.git",
                Some(("git.example.com:8080", "team/app")),
            ),
            (
                "http://git.example.com:80/team/app",
                Some(("git.example.com", "team/app")),
            ),
            (
                "git://git.example.com/team/app.git",
                Some(("git.example.com", "team/app")),
            ),
            (
                "git+ssh://git@host.example/team/app",
                Some(("host.example", "team/app")),
            ),
            ("ssh://[::1]:22/team/app.git", Some(("[::1]", "team/app"))),
            // Not remotes: local paths, file URLs, a single segment.
            ("C:/work/repo", None),
            ("C:\\work\\repo", None),
            ("c:/Users/me/repo.git", None),
            ("/srv/git/repo.git", None),
            ("../sibling/repo", None),
            ("./repo", None),
            ("file:///srv/git/team/repo.git", None),
            ("https://github.com/only-owner", None),
            ("git@github.com:repo.git", None),
            ("https://github.com//repo", None),
            ("", None),
            ("not-a-url", None),
        ];
        for (url, want) in cases {
            let got = parse_remote_url(url).map(|p| (p.host, p.path));
            let want = want.map(|(h, p)| (h.to_string(), p.to_string()));
            assert_eq!(got, want, "{url}");
        }
    }

    #[test]
    fn ssh_shapes_are_marked_for_alias_resolution() {
        assert!(parse_remote_url("git@work:team/app.git").unwrap().ssh);
        assert!(parse_remote_url("ssh://git@work/team/app.git").unwrap().ssh);
        assert!(!parse_remote_url("https://work/team/app.git").unwrap().ssh);
    }

    #[test]
    fn resolves_literal_ssh_aliases_only() {
        let cfg = "\
# personal
Host *
  ServerAliveInterval 30
  HostName ignored.example

Host work-gl gl-work
  HostName GitLab.Example.com
  User git

Host gh-alt
    HostName=github.com

Match host other
  HostName nope.example
";
        assert_eq!(
            resolve_ssh_alias("work-gl", cfg).as_deref(),
            Some("gitlab.example.com")
        );
        assert_eq!(
            resolve_ssh_alias("gl-work", cfg).as_deref(),
            Some("gitlab.example.com")
        );
        assert_eq!(
            resolve_ssh_alias("gh-alt", cfg).as_deref(),
            Some("github.com")
        );
        assert_eq!(resolve_ssh_alias("unknown", cfg), None);
        assert_eq!(resolve_ssh_alias("other", cfg), None);
    }

    #[test]
    fn identity_keeps_every_namespace_level() {
        let r = repository_from_url("git@gitlab.com:group/sub/app.git", None).unwrap();
        assert_eq!(r.host, "gitlab.com");
        assert_eq!(r.namespace, "group/sub");
        assert_eq!(r.name, "app");
        assert_eq!(r.full_path, "group/sub/app");
        assert_eq!(r.web_url, "https://gitlab.com/group/sub/app");
    }

    #[test]
    fn an_ssh_alias_resolves_to_its_host_but_https_hosts_do_not() {
        let cfg = "Host work\n  HostName gitlab.example.com\n";
        let r = repository_from_url("git@work:team/app.git", Some(cfg)).unwrap();
        assert_eq!(r.host, "gitlab.example.com");
        assert_eq!(r.web_url, "https://gitlab.example.com/team/app");
        let r = repository_from_url("https://work/team/app.git", Some(cfg)).unwrap();
        assert_eq!(r.host, "work");
    }
}
