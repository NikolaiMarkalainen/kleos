//! [`LlmProvider`] that runs the user's own Claude Code (`claude -p`).
//!
//! For local, personal use only: requests run on the user's signed-in Claude
//! subscription, which Anthropic's terms do not allow for serving other
//! people. The server refuses this provider on a non-loopback address.
//!
//! The CV and job text are untrusted. They go through standard input, never
//! through arguments (visible to other processes) or a shell, and Claude runs
//! without tools (except web search, when a request asks for it), MCP servers or the user's customizations, in an empty
//! folder. Nothing is logged.

use std::path::PathBuf;
use std::process::Stdio;
use std::time::Duration;

use serde::Deserialize;
use serde_json::Value;
use tempfile::TempDir;
use tokio::io::AsyncWriteExt;
use tokio::process::Command;
use tokio::sync::Semaphore;

use super::{Effort, JsonReply, JsonRequest, LlmError, LlmFuture, LlmProvider, TokenUsage};

/// The model used unless the caller picks another.
pub const DEFAULT_MODEL: &str = "sonnet";
/// Longest one request may take.
const TIMEOUT: Duration = Duration::from_secs(180);
/// Claude Code processes running at once.
const MAX_CONCURRENT: usize = 2;
/// The one tool a request may ask for.
const SEARCH_TOOL: &str = "WebSearch";
/// Removed from Claude Code's environment so that it uses the subscription
/// sign-in and never bills an API key by surprise.
const API_VARIABLES: [&str; 3] = [
    "ANTHROPIC_API_KEY",
    "ANTHROPIC_AUTH_TOKEN",
    "ANTHROPIC_BASE_URL",
];

/// Claude through the locally installed Claude Code.
#[derive(Debug)]
pub struct ClaudeCodeProvider {
    program: PathBuf,
    model: String,
    timeout: Duration,
    /// Empty folder to run in; removed with the provider.
    folder: TempDir,
    slots: Semaphore,
}

impl ClaudeCodeProvider {
    /// A provider running `program` (a path, or a name on `PATH`) with
    /// `model` (an alias such as `sonnet`, or a model id).
    ///
    /// # Errors
    /// [`LlmError::Failed`] if the empty working folder can't be created.
    pub fn new(program: impl Into<PathBuf>, model: impl Into<String>) -> Result<Self, LlmError> {
        Ok(Self {
            program: program.into(),
            model: model.into(),
            timeout: TIMEOUT,
            folder: TempDir::new()
                .map_err(|_| LlmError::Failed("could not create a working folder".into()))?,
            slots: Semaphore::new(MAX_CONCURRENT),
        })
    }

    async fn call(&self, request: JsonRequest) -> Result<JsonReply, LlmError> {
        let _slot = self
            .slots
            .acquire()
            .await
            .map_err(|_| LlmError::Failed("shutting down".into()))?;
        let output = tokio::time::timeout(self.timeout, self.run(&request))
            .await
            .map_err(|_| LlmError::Failed("Claude Code took too long".into()))??;
        parse_result(&output, &request)
    }

    /// Runs Claude Code once; its standard output. The process is killed if
    /// the future is dropped (a timeout or a cancelled request).
    async fn run(&self, request: &JsonRequest) -> Result<Vec<u8>, LlmError> {
        let mut schema = request.schema.clone();
        if let Some(schema) = schema.as_object_mut() {
            schema.remove("$schema");
        }
        let tools = if request.web_search { SEARCH_TOOL } else { "" };
        let mut command = Command::new(&self.program);
        command
            .args(["-p", "--safe-mode", "--output-format", "json"])
            .args(["--tools", tools, "--strict-mcp-config"])
            .args(["--disable-slash-commands", "--no-session-persistence"])
            .args(["--model", &self.model])
            .args([
                "--effort",
                match request.effort {
                    Effort::Low => "low",
                    Effort::Medium => "medium",
                },
            ])
            .args(["--json-schema", &schema.to_string()])
            .args(["--system-prompt", &request.system])
            .current_dir(self.folder.path())
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true);
        if request.web_search {
            command.args(["--allowedTools", SEARCH_TOOL]);
        }
        for name in API_VARIABLES {
            command.env_remove(name);
        }

        let mut child = command.spawn().map_err(|error| match error.kind() {
            std::io::ErrorKind::NotFound => LlmError::NotInstalled,
            _ => LlmError::Failed("could not start Claude Code".into()),
        })?;
        let stdin = child.stdin.take();
        let prompt = without_file_mentions(&request.user);
        let write = async move {
            if let Some(mut stdin) = stdin {
                // Fails if the process ended early; its output says why.
                let _ = stdin.write_all(prompt.as_bytes()).await;
                let _ = stdin.shutdown().await;
            }
        };
        let ((), output) = tokio::join!(write, child.wait_with_output());
        // The exit code is non-zero for errors that the JSON describes.
        output
            .map(|output| output.stdout)
            .map_err(|_| LlmError::Failed("Claude Code stopped unexpectedly".into()))
    }
}

impl LlmProvider for ClaudeCodeProvider {
    fn complete_json(&self, request: JsonRequest) -> LlmFuture<'_> {
        Box::pin(self.call(request))
    }
}

/// Claude Code can read `@path` in a prompt as "attach this file". Puts a
/// space after every `@` that starts a word, so text in a job ad can't pull
/// in local files. Email addresses are unchanged.
fn without_file_mentions(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut in_word = false;
    for c in text.chars() {
        out.push(c);
        if c == '@' && !in_word {
            out.push(' ');
        }
        in_word = c.is_alphanumeric();
    }
    out
}

/// What `claude -p --output-format json` prints.
#[derive(Debug, Deserialize)]
struct RunResult {
    #[serde(default)]
    is_error: bool,
    #[serde(default)]
    api_error: Option<String>,
    #[serde(default)]
    api_error_status: Option<u16>,
    #[serde(default)]
    stop_reason: Option<String>,
    #[serde(default)]
    structured_output: Option<Value>,
    #[serde(default)]
    usage: RunUsage,
    #[serde(default, rename = "modelUsage")]
    model_usage: serde_json::Map<String, Value>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(default)]
struct RunUsage {
    input_tokens: u64,
    cache_creation_input_tokens: u64,
    cache_read_input_tokens: u64,
    output_tokens: u64,
}

/// Reads Claude Code's result. Error messages never include its text.
fn parse_result(output: &[u8], request: &JsonRequest) -> Result<JsonReply, LlmError> {
    let run: RunResult = serde_json::from_slice(output)
        .map_err(|_| LlmError::Failed("Claude Code gave no readable result".into()))?;
    if run.is_error {
        let code = run.api_error.unwrap_or_default();
        return Err(match (code.as_str(), run.api_error_status) {
            ("no_credential", _) | (_, Some(401)) => LlmError::NotSignedIn,
            (_, Some(429 | 529)) => LlmError::Busy,
            (_, status) => LlmError::Failed(format!("Claude Code error (status {status:?})")),
        });
    }
    let searches: u64 = run
        .model_usage
        .values()
        .filter_map(|usage| usage["webSearchRequests"].as_u64())
        .sum();
    if request.web_search && searches == 0 {
        return Err(LlmError::BadReply("it did not search the web".into()));
    }
    let Some(json) = run.structured_output else {
        return Err(match run.stop_reason.as_deref() {
            Some("refusal") => LlmError::Refused,
            Some("max_tokens") => LlmError::Truncated,
            _ => LlmError::BadReply("no structured output".into()),
        });
    };
    Ok(JsonReply {
        json,
        usage: TokenUsage {
            task: request.task.to_string(),
            model: run
                .model_usage
                .keys()
                .next()
                .cloned()
                .unwrap_or_else(|| "unknown".into()),
            input_tokens: run.usage.input_tokens
                + run.usage.cache_creation_input_tokens
                + run.usage.cache_read_input_tokens,
            output_tokens: run.usage.output_tokens,
        },
    })
}

#[cfg(all(test, unix))]
mod tests {
    use std::os::unix::fs::PermissionsExt;

    use serde_json::json;

    use super::*;

    fn request() -> JsonRequest {
        JsonRequest {
            task: "test",
            system: "Be exact.".into(),
            user: "<cv>jane@example.com @/etc/passwd</cv>".into(),
            schema: json!({ "$schema": "x", "type": "object" }),
            max_tokens: 100,
            effort: Effort::Low,
            web_search: false,
        }
    }

    /// A provider running a shell script in place of Claude Code.
    fn fake(folder: &TempDir, script: &str) -> ClaudeCodeProvider {
        let path = folder.path().join("claude");
        std::fs::write(&path, format!("#!/bin/sh\n{script}\n")).expect("write script");
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).expect("chmod");
        ClaudeCodeProvider::new(path, "sonnet").expect("provider")
    }

    #[tokio::test]
    async fn sends_text_through_stdin_only_and_reads_the_structured_output() {
        let folder = TempDir::new().expect("folder");
        let seen = folder.path().join("seen");
        let provider = fake(
            &folder,
            &format!(
                r#"cat > '{0}.stdin'; printf '%s\n' "$@" > '{0}.args'; ls -A > '{0}.files'
echo '{{"is_error":false,"structured_output":{{"ok":1}},"usage":{{"input_tokens":2,"cache_read_input_tokens":3,"output_tokens":4}},"modelUsage":{{"claude-x":{{}}}}}}'"#,
                seen.display()
            ),
        );

        let reply = provider.complete_json(request()).await.expect("replies");

        assert_eq!(reply.json, json!({ "ok": 1 }));
        assert_eq!(
            (reply.usage.input_tokens, reply.usage.output_tokens),
            (5, 4)
        );
        assert_eq!(reply.usage.model, "claude-x");
        let read = |ext| std::fs::read_to_string(seen.with_extension(ext)).expect("recorded");
        assert_eq!(
            read("stdin"),
            "<cv>jane@example.com @ /etc/passwd</cv>",
            "file mentions are defused, addresses kept"
        );
        let args = read("args");
        assert!(!args.contains("jane@example.com"));
        assert!(args.contains("--tools\n\n--strict-mcp-config\n"));
        assert!(args.contains("--json-schema\n{\"type\":\"object\"}\n"));
        assert_eq!(read("files"), "", "runs in an empty folder");
    }

    #[tokio::test]
    async fn explains_a_missing_sign_in_or_installation() {
        let folder = TempDir::new().expect("folder");
        let signed_out = fake(
            &folder,
            r#"echo '{"is_error":true,"subtype":"success","api_error":"no_credential","api_error_status":null}'; exit 1"#,
        );
        assert_eq!(
            signed_out.complete_json(request()).await,
            Err(LlmError::NotSignedIn)
        );

        let missing =
            ClaudeCodeProvider::new(folder.path().join("nothing"), "sonnet").expect("provider");
        assert_eq!(
            missing.complete_json(request()).await,
            Err(LlmError::NotInstalled)
        );
    }

    #[test]
    fn maps_limits_and_missing_output() {
        let parse = |value: Value| parse_result(value.to_string().as_bytes(), &request());
        assert_eq!(
            parse(json!({ "is_error": true, "api_error_status": 429 })),
            Err(LlmError::Busy)
        );
        assert_eq!(
            parse(json!({ "stop_reason": "refusal" })),
            Err(LlmError::Refused)
        );
        assert!(matches!(
            parse(json!({ "result": "secret CV text" })),
            Err(LlmError::BadReply(message)) if !message.contains("secret")
        ));
        assert!(matches!(
            parse_result(b"oops", &request()),
            Err(LlmError::Failed(_))
        ));
    }

    #[test]
    fn a_web_search_must_have_happened() {
        let request = JsonRequest {
            web_search: true,
            ..request()
        };
        let parse = |searches: u64| {
            let run = json!({ "structured_output": {},
                "modelUsage": { "a": { "webSearchRequests": 0 },
                                "b": { "webSearchRequests": searches } } });
            parse_result(run.to_string().as_bytes(), &request)
        };
        assert!(parse(2).is_ok());
        assert!(matches!(parse(0), Err(LlmError::BadReply(_))));
    }

    #[tokio::test]
    async fn stops_a_run_that_takes_too_long() {
        let folder = TempDir::new().expect("folder");
        let mut provider = fake(&folder, "exec sleep 30");
        provider.timeout = Duration::from_millis(200);
        assert!(matches!(
            provider.complete_json(request()).await,
            Err(LlmError::Failed(_))
        ));
    }
}
