//! Calls to a large language model (LLM), behind one interface.
//!
//! The rest of the library asks for JSON that matches a schema through
//! [`LlmProvider`] and never names a provider, so the model or the provider
//! can change without touching the callers. [`claude_code::ClaudeCodeProvider`]
//! runs the user's own Claude Code; [`claude::ClaudeProvider`] uses the API.
//!
//! Every reply carries its [`TokenUsage`], so the cost of each request can be
//! recorded. Prompts and replies may contain CV text: implementations must
//! never log them.

pub mod claude;
pub mod claude_code;

use std::future::Future;
use std::pin::Pin;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use thiserror::Error;

/// A request for one JSON value.
#[derive(Debug, Clone)]
pub struct JsonRequest {
    /// Short name of the task, for usage records (e.g. `cv_extract`).
    pub task: &'static str,
    /// Instructions for the model.
    pub system: String,
    /// The input: the user's data, marked as data in the prompt.
    pub user: String,
    /// JSON Schema the reply must match.
    pub schema: Value,
    /// Most tokens the reply may use.
    pub max_tokens: u32,
    /// How much thought the task needs.
    pub effort: Effort,
    /// Whether the model must search the web first. The input then reaches a
    /// search engine: never put personal data in it.
    pub web_search: bool,
}

/// How much thought a task needs: more costs more tokens.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Effort {
    /// Simple work, such as copying text into fields.
    Low,
    /// Judgment, such as rewording text well.
    Medium,
}

/// The JSON the model returned and what it cost.
#[derive(Debug, Clone, PartialEq)]
pub struct JsonReply {
    pub json: Value,
    pub usage: TokenUsage,
}

/// Tokens one request used, for cost records.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TokenUsage {
    /// The task the request was for.
    pub task: String,
    /// The model that answered.
    pub model: String,
    pub input_tokens: u64,
    pub output_tokens: u64,
}

/// Why an LLM request failed. Messages never contain prompts, replies or
/// credentials.
#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum LlmError {
    /// The local AI program is not installed.
    #[error("Claude Code is not installed")]
    NotInstalled,
    /// The local AI program has no signed-in account.
    #[error("Claude Code is not signed in")]
    NotSignedIn,
    /// The provider is overloaded or rate-limits us; try again later.
    #[error("the AI service is busy, try again later")]
    Busy,
    /// The model declined the request.
    #[error("the AI model declined the request")]
    Refused,
    /// The reply hit the token limit before it was complete.
    #[error("the AI reply was cut off")]
    Truncated,
    /// The reply was not the JSON asked for.
    #[error("the AI reply was not valid: {0}")]
    BadReply(String),
    /// The request failed for another reason (network, credentials, ...).
    #[error("the AI request failed: {0}")]
    Failed(String),
}

/// A boxed future, so [`LlmProvider`] can be used as `dyn LlmProvider`.
pub type LlmFuture<'a> = Pin<Box<dyn Future<Output = Result<JsonReply, LlmError>> + Send + 'a>>;

/// Something that can answer a [`JsonRequest`].
pub trait LlmProvider: Send + Sync {
    /// Asks the model for one JSON value matching `request.schema`.
    fn complete_json(&self, request: JsonRequest) -> LlmFuture<'_>;
}
