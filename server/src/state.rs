//! Shared state of the API: the AI provider and its request limit.

use std::sync::Arc;

use cv_core::llm::LlmProvider;

use crate::github::Github;
use crate::rate_limit::RateLimiter;

/// Default number of AI requests allowed per IP address per hour.
pub const DEFAULT_AI_REQUESTS_PER_HOUR: u32 = 20;

/// State shared by all requests.
#[derive(Clone)]
pub struct AppState {
    /// The AI provider, or `None` when no API key is configured: AI
    /// endpoints then answer `503 ai_unavailable`.
    pub(crate) llm: Option<Arc<dyn LlmProvider>>,
    pub(crate) ai_limiter: Arc<RateLimiter>,
    pub(crate) github: Github,
}

impl AppState {
    /// State with `llm` (if any) and `ai_requests_per_hour` AI requests per
    /// IP address per hour.
    pub fn new(llm: Option<Arc<dyn LlmProvider>>, ai_requests_per_hour: u32) -> Self {
        Self {
            llm,
            ai_limiter: Arc::new(RateLimiter::per_hour(ai_requests_per_hour)),
            github: Github::default(),
        }
    }

    /// State without AI.
    pub fn without_ai() -> Self {
        Self::new(None, DEFAULT_AI_REQUESTS_PER_HOUR)
    }
}

impl std::fmt::Debug for AppState {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("AppState")
            .field("ai_enabled", &self.llm.is_some())
            .finish_non_exhaustive()
    }
}
