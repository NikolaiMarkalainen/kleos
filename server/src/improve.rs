//! `POST /api/cv/improve`: proposes better wording for a CV, for review.
//!
//! The request body is JSON: `{ "content": CvContent, "jobDescription"?:
//! string,
//! "answers"?: [{ path, question, answer }], "keywords"?: [Keyword] }`: the `content` from `POST /api/cv/extract` (with any edits the
//! user made) and, optionally, the text of a job ad. With a job ad, the
//! proposals are tailored to it and `jobMatch` says which of its ATS
//! keywords the CV has. `answers` are the user's answers to earlier
//! `questions`: facts the proposals may use. `keywords` (from an earlier
//! `jobMatch` for the same job ad) measures the CV against the same list again. The optional `lang`
//! query parameter (`en` or `fi`) sets the language of reasons and
//! questions. Responds `200` with [`Improvement`]: proposals (original and
//! proposed text, reason, the items it is based on), questions about
//! missing facts, and the proposals rejected for adding facts. Nothing is
//! applied or stored.
//!
//! Costs money per call: limited per IP address like `/api/cv/extract`.

use axum::Json;
use axum::extract::rejection::JsonRejection;
use axum::extract::{Query, State};
use cv_core::{
    Answer, CvContent, ImproveError, ImproveOptions, Improvement, Keyword, improve_content,
};
use serde::Deserialize;

use crate::cv::SectionsQuery;
use crate::error::ApiError;
use crate::state::AppState;

/// Body of `POST /api/cv/improve`.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ImproveBody {
    content: CvContent,
    /// The job ad's text, to tailor the proposals to and match keywords
    /// against. Sent to the AI; never stored or logged.
    #[serde(default)]
    job_description: Option<String>,
    /// The user's answers to earlier questions.
    #[serde(default)]
    answers: Vec<Answer>,
    /// The job ad's keywords from an earlier `jobMatch`.
    #[serde(default)]
    keywords: Vec<Keyword>,
}

pub(crate) async fn improve(
    State(state): State<AppState>,
    Query(query): Query<SectionsQuery>,
    body: Result<Json<ImproveBody>, JsonRejection>,
) -> Result<Json<Improvement>, ApiError> {
    let language = query.language()?;
    let llm = state.llm.clone().ok_or(ApiError::AiUnavailable)?;
    let Json(body) = body.map_err(|_| ApiError::BadJson)?;

    let options = ImproveOptions {
        job_description: body.job_description.as_deref(),
        answers: &body.answers,
        keywords: &body.keywords,
    };
    let improvement = improve_content(llm.as_ref(), &body.content, language, options)
        .await
        .map_err(ApiError::from)?;
    log_usage(&improvement);
    Ok(Json(improvement))
}

impl From<ImproveError> for ApiError {
    fn from(error: ImproveError) -> Self {
        match error {
            ImproveError::NoText => Self::NoText,
            ImproveError::TooLong => Self::CvTooLong,
            ImproveError::JobTooLong => Self::JobTooLong,
            ImproveError::AnswersTooLong => Self::AnswersTooLong,
            ImproveError::Llm(error) => Self::Ai(error),
        }
    }
}

/// Logs token usage and counts only: never CV or job text.
pub(crate) fn log_usage(improvement: &Improvement) {
    let usage = &improvement.usage;
    println!(
        "llm usage: task={} model={} input_tokens={} output_tokens={} proposals={} rejected={}",
        usage.task,
        usage.model,
        usage.input_tokens,
        usage.output_tokens,
        improvement.proposals.len(),
        improvement.rejected.len()
    );
    if let Some(matched) = &improvement.job_match {
        println!(
            "job match: score={} keywords={}",
            matched.score,
            matched.keywords.len()
        );
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use axum::body::Body;
    use axum::http::{Request, StatusCode, header};
    use cv_core::llm::{JsonReply, JsonRequest, LlmFuture, LlmProvider, TokenUsage};
    use http_body_util::BodyExt;
    use serde_json::{Value, json};
    use tower::ServiceExt;

    use crate::{AppState, DEFAULT_ALLOWED_ORIGINS, router_with};

    struct FakeProvider(Value);

    impl LlmProvider for FakeProvider {
        fn complete_json(&self, request: JsonRequest) -> LlmFuture<'_> {
            let reply = JsonReply {
                json: self.0.clone(),
                usage: TokenUsage {
                    task: request.task.to_string(),
                    model: "fake".into(),
                    input_tokens: 10,
                    output_tokens: 5,
                },
            };
            Box::pin(async move { Ok(reply) })
        }
    }

    async fn post(state: AppState, path: &str, body: &str) -> (StatusCode, Value) {
        let app = router_with(DEFAULT_ALLOWED_ORIGINS, state).expect("router");
        let request = Request::post(path)
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(body.to_string()))
            .expect("request builds");
        let response = app.oneshot(request).await.expect("responds");
        let status = response.status();
        let bytes = response
            .into_body()
            .collect()
            .await
            .expect("body")
            .to_bytes();
        (status, serde_json::from_slice(&bytes).expect("JSON"))
    }

    fn content() -> Value {
        json!({
            "name": "Jane Example", "headline": null,
            "contact": { "email": null, "phone": null, "location": null,
                         "linkedin": null, "websites": [] },
            "summary": null,
            "experience": [{ "title": "Senior Engineer", "employer": "Acme Oy",
                             "location": null, "start": "2022", "end": null,
                             "highlights": ["worked on billing in Rust"] }],
            "education": [], "skills": [], "languages": [],
            "certifications": [], "projects": [], "otherSections": []
        })
    }

    fn state() -> AppState {
        AppState::new(
            Some(Arc::new(FakeProvider(json!({
                "proposals": [
                    { "path": "experience[0].highlights[0]",
                      "proposed": "Built the billing service in Rust.",
                      "reason": "Starts with a verb.", "basedOn": [] },
                    { "path": "experience[0].highlights[0]",
                      "proposed": "Built billing on AWS for 3 teams.",
                      "reason": "More impressive.", "basedOn": [] }
                ],
                "questions": []
            })))),
            5,
        )
    }

    #[tokio::test]
    async fn translates_items_and_needs_a_job_for_a_letter() {
        let llm = FakeProvider(json!({ "items": [{ "path": "a", "text": "Built it" }] }));
        let state = AppState::new(Some(Arc::new(llm)), 5);
        let body = json!({ "to": "en", "items": [{ "path": "a", "text": "Rakensi sen" },
                                                  { "path": "b", "text": "Kesken" }] });

        let (status, json) = post(state.clone(), "/api/cv/translate", &body.to_string()).await;

        assert_eq!(status, StatusCode::OK, "{json}");
        assert_eq!(json["items"][0]["text"], "Built it");
        assert_eq!(json["items"][1]["kept"], true);

        let body = json!({ "content": content(), "jobDescription": " " }).to_string();
        let (status, json) = post(state, "/api/cv/cover-letter", &body).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(json["error"]["code"], "missing_job");
    }

    #[tokio::test]
    async fn writes_a_profile() {
        let llm = FakeProvider(json!({ "profile": "Engineer on Kafka.", "reason": "Why." }));
        let state = AppState::new(Some(Arc::new(llm)), 5);
        let body = json!({ "content": content(), "jobDescription": "Kafka",
                           "instructions": "Short", "bringOut": ["Acme"] });

        let (status, json) = post(state, "/api/cv/profile?lang=en", &body.to_string()).await;

        assert_eq!(status, StatusCode::OK, "{json}");
        assert_eq!(json["text"], "Engineer on Kafka.");
        assert_eq!(json["toCheck"], json!(["Kafka"]));
    }

    #[tokio::test]
    async fn rewrites_one_entry() {
        let llm = FakeProvider(json!({ "highlights": ["Built billing on AWS."], "reason": "Why." }));
        let state = AppState::new(Some(Arc::new(llm)), 5);
        let body = json!({ "entry": { "title": "Engineer", "highlights": ["worked on billing"] },
                           "instructions": "Shorter" });

        let (status, json) = post(state, "/api/cv/entry?lang=en", &body.to_string()).await;

        assert_eq!(status, StatusCode::OK, "{json}");
        assert_eq!(json["highlights"], json!(["Built billing on AWS."]));
        assert_eq!(json["toCheck"], json!(["AWS"]));
    }

    #[tokio::test]
    async fn writes_projects_from_github() {
        let llm = FakeProvider(json!({ "projects": [{ "id": "jane/chess", "name": "Chess",
            "technologies": ["TypeScript"], "highlights": ["Built a chess game."] }] }));
        let mut state = AppState::new(Some(Arc::new(llm)), 5);
        state.github = crate::github::tests::fake_github().await;

        let (status, json) =
            post(state.clone(), "/api/github/repos", r#"{"user":" jane "}"#).await;
        assert_eq!(status, StatusCode::OK, "{json}");
        assert_eq!(json["repos"][0]["id"], "jane/chess");

        let path = "/api/cv/projects?lang=fi";
        let (status, json) = post(state.clone(), path, r#"{"repos":["jane/chess"]}"#).await;
        assert_eq!(status, StatusCode::OK, "{json}");
        assert_eq!(json["projects"][0]["name"], "Chess");
        assert_eq!(json["projects"][0]["toCheck"], json!([]));

        let (status, json) = post(state.clone(), path, r#"{"repos":["jane/gone"]}"#).await;
        assert_eq!(status, StatusCode::NOT_FOUND);
        assert_eq!(json["error"]["code"], "github_not_found");
        let (status, _) = post(state, path, r#"{"repos":[]}"#).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
    }

    #[tokio::test]
    async fn suggests_skills_in_demand() {
        let llm = FakeProvider(json!({ "ideas": [{
            "skill": "Kubernetes", "fit": "learn", "reason": "Asked for.",
            "relatedSkill": "Rust", "sourceTitle": "Ad", "sourceUrl": "https://example.com"
        }] }));
        let body = json!({ "content": content(), "jobKeywords": ["Linux"] }).to_string();

        let state = AppState::new(Some(Arc::new(llm)), 5);
        let (status, json) = post(state, "/api/cv/trends?lang=fi", &body).await;

        assert_eq!(status, StatusCode::OK, "{json}");
        assert_eq!(json["ideas"][0]["fit"], "learn");
        assert_eq!(json["ideas"][0]["sourceUrl"], "https://example.com");
    }

    #[tokio::test]
    async fn returns_checked_proposals() {
        let body = json!({ "content": content() }).to_string();

        let (status, json) = post(state(), "/api/cv/improve?lang=en", &body).await;

        assert_eq!(status, StatusCode::OK, "{json}");
        assert_eq!(json["proposals"][0]["id"], "p1");
        assert_eq!(
            json["proposals"][0]["original"],
            "worked on billing in Rust"
        );
        assert_eq!(
            json["proposals"][0]["proposed"],
            "Built the billing service in Rust."
        );
        assert_eq!(json["rejected"][0]["reason"]["type"], "new_facts");
        assert_eq!(json["rejected"][0]["reason"]["terms"], json!(["AWS", "3"]));
        assert_eq!(json["usage"]["task"], "cv_improve");
    }

    #[tokio::test]
    async fn matches_a_job_description() {
        let body = json!({ "content": content(), "jobDescription": "Must know Rust." }).to_string();

        let (status, json) = post(state(), "/api/cv/improve", &body).await;

        assert_eq!(status, StatusCode::OK, "{json}");
        assert_eq!(json["jobMatch"]["score"], 0);
        assert_eq!(json["jobMatch"]["keywords"], json!([]));

        let long = "x".repeat(cv_core::MAX_JOB_CHARS + 1);
        let body = json!({ "content": content(), "jobDescription": long }).to_string();
        let (status, json) = post(state(), "/api/cv/improve", &body).await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(json["error"]["code"], "job_too_long");
    }

    #[tokio::test]
    async fn rejects_bad_json_and_missing_ai() {
        let (status, json) = post(state(), "/api/cv/improve", "{ not json").await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(json["error"]["code"], "bad_json");

        let body = json!({ "content": content() }).to_string();
        let (status, json) = post(AppState::without_ai(), "/api/cv/improve", &body).await;
        assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
        assert_eq!(json["error"]["code"], "ai_unavailable");
    }
}
