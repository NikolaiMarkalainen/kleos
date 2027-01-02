//! Reads a person's public repositories from GitHub, without signing in.
//!
//! Only GitHub's own hosts are called, with names that [`is_user`] and
//! [`is_repo`] accept, so a request can't point the server anywhere else.
//! Every answer has a size limit. Only the README, file names and files that
//! list dependencies are read: never settings files, which may hold secrets.

use std::time::Duration;

use cv_core::{RepoFile, RepoSource};
use reqwest::header::ACCEPT;
use reqwest::{Client, Response, StatusCode};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use tokio::task::JoinSet;

const API: &str = "https://api.github.com";
const RAW: &str = "https://raw.githubusercontent.com";
const TIMEOUT: Duration = Duration::from_secs(20);
/// Largest JSON answer; the file list of a big repository is the longest.
const MAX_JSON_BYTES: usize = 8 * 1024 * 1024;
const MAX_README_CHARS: usize = 8_000;
const MAX_MANIFESTS: usize = 5;
const MAX_MANIFEST_CHARS: usize = 2_500;
const MAX_FILES: usize = 120;
/// Files that say what a project is built with.
const MANIFESTS: &[&str] = &[
    "package.json",
    "Cargo.toml",
    "go.mod",
    "pyproject.toml",
    "requirements.txt",
    "pubspec.yaml",
    "pom.xml",
    "build.gradle",
    "build.gradle.kts",
    "composer.json",
    "Gemfile",
    "CMakeLists.txt",
    "Dockerfile",
];
/// Folders with other people's or generated code.
const SKIPPED_FOLDERS: &[&str] = &[
    "node_modules",
    "vendor",
    "dist",
    "build",
    "target",
    "bin",
    "obj",
];

/// Why GitHub could not be read.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum GithubError {
    /// Not a name GitHub allows.
    BadName,
    /// No such user or public repository.
    NotFound,
    /// GitHub's hourly limit for requests without a sign-in.
    Limited,
    Failed,
}

/// A repository to choose from.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Repo {
    /// `owner/name`.
    pub id: String,
    pub name: String,
    pub description: Option<String>,
    pub language: Option<String>,
    /// When it last changed, as GitHub writes it.
    pub pushed_at: Option<String>,
}

#[derive(Debug, Deserialize)]
struct ApiRepo {
    name: String,
    full_name: String,
    description: Option<String>,
    language: Option<String>,
    pushed_at: Option<String>,
    #[serde(default)]
    fork: bool,
    #[serde(default)]
    size: u64,
    #[serde(default)]
    topics: Vec<String>,
}

#[derive(Debug, Deserialize)]
struct Tree {
    tree: Vec<TreeItem>,
}

#[derive(Debug, Deserialize)]
struct TreeItem {
    path: String,
    #[serde(rename = "type")]
    kind: String,
}

/// A GitHub client; cheap to clone.
#[derive(Debug, Clone)]
pub struct Github {
    http: Client,
    api: String,
    raw: String,
}

impl Default for Github {
    fn default() -> Self {
        Self::at(API, RAW)
    }
}

impl Github {
    /// A client for other addresses, for tests.
    pub(crate) fn at(api: &str, raw: &str) -> Self {
        let http = Client::builder()
            .user_agent("kleos")
            .timeout(TIMEOUT)
            .build()
            .unwrap_or_default();
        Self {
            http,
            api: api.to_string(),
            raw: raw.to_string(),
        }
    }

    /// The user's own public repositories, latest change first. Forks, empty
    /// ones and the profile page are left out.
    pub(crate) async fn repos(&self, user: &str) -> Result<Vec<Repo>, GithubError> {
        if !is_user(user) {
            return Err(GithubError::BadName);
        }
        let path = format!("/users/{user}/repos?per_page=100&sort=pushed&type=owner");
        let repos: Vec<ApiRepo> = self.json(&path).await?;
        Ok(repos
            .into_iter()
            .filter(|r| !r.fork && r.size > 0 && !r.name.eq_ignore_ascii_case(user))
            .map(|r| Repo {
                id: r.full_name,
                name: r.name,
                description: r.description,
                language: r.language,
                pushed_at: r.pushed_at,
            })
            .collect())
    }

    /// Reads what `ids` (`owner/name`) are about, in the same order.
    pub(crate) async fn sources(&self, ids: &[String]) -> Result<Vec<RepoSource>, GithubError> {
        if !ids.iter().all(|id| is_repo(id)) {
            return Err(GithubError::BadName);
        }
        let mut tasks = JoinSet::new();
        for (index, id) in ids.iter().cloned().enumerate() {
            let github = self.clone();
            tasks.spawn(async move { (index, github.source(&id).await) });
        }
        let mut sources = Vec::new();
        while let Some(done) = tasks.join_next().await {
            let (index, source) = done.map_err(|_| GithubError::Failed)?;
            sources.push((index, source?));
        }
        sources.sort_by_key(|(index, _)| *index);
        Ok(sources.into_iter().map(|(_, source)| source).collect())
    }

    async fn source(&self, id: &str) -> Result<RepoSource, GithubError> {
        let repo_path = format!("/repos/{id}");
        let languages_path = format!("/repos/{id}/languages");
        let tree_path = format!("/repos/{id}/git/trees/HEAD?recursive=1");
        let (repo, languages, tree) = tokio::try_join!(
            self.json::<ApiRepo>(&repo_path),
            self.json::<serde_json::Map<String, serde_json::Value>>(&languages_path),
            self.json::<Tree>(&tree_path),
        )?;
        let mut languages: Vec<(String, u64)> = languages
            .into_iter()
            .map(|(name, bytes)| (name, bytes.as_u64().unwrap_or(0)))
            .collect();
        languages.sort_by_key(|(_, bytes)| std::cmp::Reverse(*bytes));

        let mut files: Vec<String> = tree
            .tree
            .into_iter()
            .filter(|item| item.kind == "blob")
            .map(|item| item.path)
            .filter(|path| !path.split('/').any(|part| SKIPPED_FOLDERS.contains(&part)))
            .collect();
        // Files near the top say the most about the whole.
        files.sort_by_key(|path| path.matches('/').count());
        let readme = files
            .iter()
            .find(|path| is_readme(path))
            .cloned()
            .unwrap_or_default();
        let mut manifests = Vec::new();
        for path in files
            .iter()
            .filter(|path| is_manifest(path))
            .take(MAX_MANIFESTS)
        {
            let text = self.file(id, path, MAX_MANIFEST_CHARS).await?;
            manifests.push(RepoFile {
                path: path.clone(),
                text,
            });
        }
        let readme = if readme.is_empty() {
            String::new()
        } else {
            self.file(id, &readme, MAX_README_CHARS).await?
        };
        files.truncate(MAX_FILES);
        Ok(RepoSource {
            id: id.to_string(),
            description: repo.description,
            topics: repo.topics,
            languages: languages.into_iter().map(|(name, _)| name).collect(),
            readme,
            manifests,
            files,
        })
    }

    async fn json<T: DeserializeOwned>(&self, path: &str) -> Result<T, GithubError> {
        let request = self
            .http
            .get(format!("{}{path}", self.api))
            .header(ACCEPT, "application/vnd.github+json");
        let response = check(request.send().await.map_err(|_| GithubError::Failed)?)?;
        let (bytes, complete) = read(response, MAX_JSON_BYTES).await?;
        if !complete {
            return Err(GithubError::Failed);
        }
        serde_json::from_slice(&bytes).map_err(|_| GithubError::Failed)
    }

    /// The start of a file's text; empty when it is not there.
    async fn file(&self, id: &str, path: &str, most: usize) -> Result<String, GithubError> {
        let mut url = reqwest::Url::parse(&self.raw).map_err(|_| GithubError::Failed)?;
        url.path_segments_mut()
            .map_err(|()| GithubError::Failed)?
            .extend(id.split('/'))
            .push("HEAD")
            .extend(path.split('/'));
        let response = self
            .http
            .get(url)
            .send()
            .await
            .map_err(|_| GithubError::Failed)?;
        if response.status() == StatusCode::NOT_FOUND {
            return Ok(String::new());
        }
        // A character takes at most four bytes.
        let (bytes, _) = read(check(response)?, most * 4).await?;
        Ok(String::from_utf8_lossy(&bytes).chars().take(most).collect())
    }
}

fn check(response: Response) -> Result<Response, GithubError> {
    match response.status() {
        status if status.is_success() => Ok(response),
        StatusCode::NOT_FOUND => Err(GithubError::NotFound),
        // An empty repository has no file list.
        StatusCode::CONFLICT => Err(GithubError::NotFound),
        StatusCode::FORBIDDEN | StatusCode::TOO_MANY_REQUESTS => Err(GithubError::Limited),
        _ => Err(GithubError::Failed),
    }
}

/// Up to `most` bytes of an answer, and whether that was all of it.
async fn read(mut response: Response, most: usize) -> Result<(Vec<u8>, bool), GithubError> {
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| GithubError::Failed)? {
        let room = most - bytes.len();
        if chunk.len() > room {
            bytes.extend_from_slice(&chunk[..room]);
            return Ok((bytes, false));
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok((bytes, true))
}

/// Whether `name` can be a GitHub user name.
fn is_user(name: &str) -> bool {
    (1..=39).contains(&name.len())
        && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
        && !name.starts_with('-')
}

/// Whether `id` can be a repository's `owner/name`.
fn is_repo(id: &str) -> bool {
    id.split_once('/').is_some_and(|(owner, name)| {
        is_user(owner)
            && (1..=100).contains(&name.len())
            && name != "."
            && name != ".."
            && name
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
    })
}

fn is_readme(path: &str) -> bool {
    let lower = path.to_ascii_lowercase();
    matches!(
        lower.as_str(),
        "readme.md" | "readme" | "readme.txt" | "readme.rst" | "docs/readme.md" | ".github/readme.md"
    )
}

fn is_manifest(path: &str) -> bool {
    let name = path.rsplit('/').next().unwrap_or(path);
    MANIFESTS.contains(&name) || name.ends_with(".csproj")
}

#[cfg(test)]
pub(crate) mod tests {
    use axum::Json;
    use axum::Router;
    use axum::http::StatusCode as Status;
    use axum::routing::get;
    use serde_json::json;

    use super::*;

    /// A small made-up GitHub on this computer.
    pub(crate) async fn fake_github() -> Github {
        let repo = |name: &str, fork: bool, size: u64| {
            json!({ "name": name, "full_name": format!("jane/{name}"), "fork": fork,
                    "size": size, "description": "Chess", "language": "TypeScript",
                    "pushed_at": "2026-12-01T10:00:00Z", "topics": ["chess"] })
        };
        let repos = json!([
            repo("chess", false, 9),
            repo("forked", true, 9),
            repo("empty", false, 0),
            repo("Jane", false, 1)
        ]);
        let chess = repo("chess", false, 9);
        let tree = json!({ "tree": [
            { "path": "server/src/index.ts", "type": "blob" },
            { "path": "server/package.json", "type": "blob" },
            { "path": "node_modules/x/package.json", "type": "blob" },
            { "path": "server", "type": "tree" },
            { "path": ".env", "type": "blob" },
            { "path": "README.md", "type": "blob" }
        ] });
        let app = Router::new()
            .route("/users/jane/repos", get(|| async { Json(repos) }))
            .route(
                "/users/busy/repos",
                get(|| async { (Status::FORBIDDEN, "limit") }),
            )
            .route("/repos/jane/chess", get(|| async { Json(chess) }))
            .route(
                "/repos/jane/chess/languages",
                get(|| async { Json(json!({ "CSS": 5, "TypeScript": 900 })) }),
            )
            .route(
                "/repos/jane/chess/git/trees/HEAD",
                get(|| async { Json(tree) }),
            )
            .route(
                "/raw/jane/chess/HEAD/README.md",
                get(|| async { "ä".repeat(MAX_README_CHARS + 50) }),
            )
            .route(
                "/raw/jane/chess/HEAD/server/package.json",
                get(|| async { r#"{"dependencies":{"ws":"8"}}"# }),
            );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("binds");
        let address = format!("http://{}", listener.local_addr().expect("address"));
        tokio::spawn(async move { axum::serve(listener, app).await });
        Github::at(&address, &format!("{address}/raw"))
    }

    #[tokio::test]
    async fn lists_own_repositories_only() {
        let github = fake_github().await;
        let repos = github.repos("jane").await.expect("lists");
        assert_eq!(repos.len(), 1, "{repos:?}");
        assert_eq!(repos[0].id, "jane/chess");

        assert_eq!(github.repos("nobody").await, Err(GithubError::NotFound));
        assert_eq!(github.repos("busy").await, Err(GithubError::Limited));
        assert_eq!(github.repos("../orgs").await, Err(GithubError::BadName));
    }

    #[tokio::test]
    async fn reads_the_readme_and_dependencies_but_no_settings() {
        let github = fake_github().await;
        let sources = github
            .sources(&["jane/chess".to_string()])
            .await
            .expect("reads");
        let source = &sources[0];
        assert_eq!(source.languages, ["TypeScript", "CSS"]);
        assert_eq!(source.readme.chars().count(), MAX_README_CHARS);
        assert!(source.readme.chars().all(|c| c == 'ä'));
        assert_eq!(source.manifests.len(), 1);
        assert_eq!(source.manifests[0].path, "server/package.json");
        assert_eq!(source.files.len(), 4, "{:?}", source.files);

        let missing = github.sources(&["jane/gone".to_string()]).await;
        assert_eq!(missing, Err(GithubError::NotFound));
    }

    #[test]
    fn accepts_only_names_github_allows() {
        assert!(is_repo("jane-doe/my_app.js"));
        for bad in ["jane", "jane/..", "jane/a/b", "ja ne/x", "jane/a?b", "/x", "jane/", "a.b/x"] {
            assert!(!is_repo(bad), "{bad}");
        }
    }
}
