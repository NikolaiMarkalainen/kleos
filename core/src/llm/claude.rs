//! [`LlmProvider`] for Anthropic's Claude, through the official SDK.
//!
//! Uses structured outputs, so the reply is JSON matching the schema, and
//! the server-side refusal fallback, so a declined request is retried on a
//! fallback model by the API itself. The API key is passed in by the caller
//! (the server reads it from its environment); it is never logged.

use anthropic::Client;
use anthropic::types::beta::messages::{
    BetaContentBlock, BetaEffortLevel, BetaFallbacksParam, BetaJsonOutputFormat, BetaMessageParam,
    BetaOutputConfig, BetaStopReason, MessageCreateParams,
};
use anthropic::{ApiErrorKind, CallError};

use super::{Effort, JsonReply, JsonRequest, LlmError, LlmFuture, LlmProvider, TokenUsage};

/// The model used unless the caller picks another.
pub const DEFAULT_MODEL: &str = "claude-opus-5-5";
/// Beta that enables `fallbacks`.
const FALLBACK_BETA: &str = "server-side-fallback-2026-07-01";

/// Claude through the Anthropic API.
#[derive(Clone)]
pub struct ClaudeProvider {
    client: Client,
    model: String,
}

impl std::fmt::Debug for ClaudeProvider {
    // Hand-written so the client (and its key) never shows up in output.
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("ClaudeProvider")
            .field("model", &self.model)
            .finish_non_exhaustive()
    }
}

impl ClaudeProvider {
    /// A provider using `api_key` and `model`.
    ///
    /// # Errors
    /// [`LlmError::Failed`] if the client cannot be built (e.g. an empty
    /// key). The message never contains the key.
    pub fn new(api_key: &str, model: impl Into<String>) -> Result<Self, LlmError> {
        if api_key.trim().is_empty() {
            return Err(LlmError::Failed("the API key is empty".into()));
        }
        let client = Client::new(api_key)
            .map_err(|_| LlmError::Failed("could not set up the Anthropic client".into()))?;
        Ok(Self {
            client,
            model: model.into(),
        })
    }

    async fn call(&self, request: JsonRequest) -> Result<JsonReply, LlmError> {
        let schema = anthropic::json_schema::transform(request.schema);
        let params = MessageCreateParams::new(
            self.model.as_str(),
            [BetaMessageParam::user(request.user)],
            i64::from(request.max_tokens),
        )
        .system(request.system)
        .output_config(
            BetaOutputConfig::new()
                .format(BetaJsonOutputFormat::new(schema))
                .effort(match request.effort {
                    Effort::Low => BetaEffortLevel::Low,
                    Effort::Medium => BetaEffortLevel::Medium,
                }),
        )
        .add_beta(FALLBACK_BETA)
        .fallbacks(BetaFallbacksParam::Default);

        let message = self
            .client
            .beta()
            .messages()
            .create(params)
            .await
            .map_err(call_error)?;

        match message.stop_reason {
            Some(BetaStopReason::Refusal) => return Err(LlmError::Refused),
            Some(BetaStopReason::MaxTokens) => return Err(LlmError::Truncated),
            _ => {}
        }
        // Only text after a `fallback` block comes from the model that
        // answered; anything before it is from the model that declined.
        let mut text = String::new();
        for block in &message.content {
            match block {
                BetaContentBlock::Text(block) => text.push_str(&block.text),
                other if other.kind() == "fallback" => text.clear(),
                _ => {}
            }
        }
        let json = serde_json::from_str(&text)
            .map_err(|e| LlmError::BadReply(format!("not JSON ({})", e.classify_name())))?;
        Ok(JsonReply {
            json,
            usage: TokenUsage {
                task: request.task.to_string(),
                model: model_name(&message.model),
                input_tokens: u64::try_from(message.usage.input_tokens).unwrap_or(0),
                output_tokens: u64::try_from(message.usage.output_tokens).unwrap_or(0),
            },
        })
    }
}

impl LlmProvider for ClaudeProvider {
    fn complete_json(&self, request: JsonRequest) -> LlmFuture<'_> {
        if request.web_search {
            // Without a search, trends would be guesses from old training data.
            return Box::pin(async {
                Err(LlmError::Failed("web search needs Claude Code".into()))
            });
        }
        Box::pin(self.call(request))
    }
}

/// The model's id as the API names it.
fn model_name(model: &impl serde::Serialize) -> String {
    serde_json::to_value(model)
        .ok()
        .and_then(|v| v.as_str().map(str::to_string))
        .unwrap_or_else(|| "unknown".into())
}

/// Maps an SDK error to [`LlmError`] without its details, which could
/// include request data.
fn call_error(error: CallError) -> LlmError {
    match error {
        CallError::Api(error) => match error.kind() {
            ApiErrorKind::RateLimit | ApiErrorKind::Overloaded => LlmError::Busy,
            kind => LlmError::Failed(format!("API error ({kind:?})")),
        },
        CallError::Timeout(_) => LlmError::Busy,
        _ => LlmError::Failed("could not reach the Anthropic API".into()),
    }
}

trait ClassifyName {
    fn classify_name(&self) -> &'static str;
}

impl ClassifyName for serde_json::Error {
    fn classify_name(&self) -> &'static str {
        match self.classify() {
            serde_json::error::Category::Io => "io",
            serde_json::error::Category::Syntax => "syntax",
            serde_json::error::Category::Data => "data",
            serde_json::error::Category::Eof => "incomplete",
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn refuses_an_empty_key_without_echoing_it() {
        let error = ClaudeProvider::new("  ", DEFAULT_MODEL).expect_err("empty key");
        assert_eq!(error, LlmError::Failed("the API key is empty".into()));
    }

    #[test]
    fn debug_output_hides_the_client() {
        let provider = ClaudeProvider::new("placeholder-not-a-key", DEFAULT_MODEL).expect("builds");
        let debug = format!("{provider:?}");
        assert!(debug.contains(DEFAULT_MODEL));
        assert!(!debug.contains("placeholder-not-a-key"));
    }
}
