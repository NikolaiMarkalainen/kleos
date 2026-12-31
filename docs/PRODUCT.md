# Kleos: product brief

> **The name:** *kleos* (κλέος, "KLEH-os") is Greek for renown: what others say about you. A CV is exactly that, on paper.

> Draft. This describes what we intend to build, not what exists yet. Update it as decisions are made.

## Current direction: local only (decided 2026-12-31)

Kleos runs on the user's own computer, for one user, and is **not publicly deployed**. Where this section conflicts with the rest of the brief, this section wins.

- **AI:** a local provider behind the existing `LlmProvider` interface. By default the backend runs the user's own signed-in Claude Code (`claude -p`), so no API key is needed. CV and job text still goes to Anthropic for processing. Another local model can be added behind the same interface later.
- **Never served to others this way:** Anthropic's terms don't allow a personal subscription to power a product for other people. The server refuses to use the Claude Code provider unless it listens on a loopback address. Going public would need the API-key provider.
- **One request:** the CV and the job description go in; one JSON block comes back with the CV's fields, the job match, proposed changes with reasons, and the blanks.
- **Blanks are questions, never guesses:** what the job asks for and the CV doesn't show comes back as questions. Only the user's answers become facts the AI may use.
- **On hold:** accounts, guest limits, pricing, hosting. The sections about them below apply only if Kleos goes public.

## What it is

A web product: an AI-assisted web application that helps job seekers get their CV through today's hiring process. It works in any modern browser, on desktop and mobile. It does two things:

1. **CV audit:** checks a CV against current recruitment standards and Applicant Tracking System (ATS) compatibility, and explains what to fix.
2. **Job tailoring:** adapts the CV to a specific job description, so it matches what that employer is screening for.

## Architecture

- **Frontend:** React + TypeScript + Tailwind web app in `frontend/`.
- **Backend:** Rust. A UI-free core library in `core/` holds all CV logic (parsing, audit checks, matching, tailoring, LLM calls, PDF rendering). A separate web API server (e.g. Axum) exposes it over HTTP to the frontend. The core never depends on the web server, so it stays testable on its own.
- **AI:** the product provides the LLM (decided). The backend calls the LLM provider with our own API key; users never need a key. See "AI and costs" below.
- **Hosting:** to be decided (see open decisions).

## AI and costs

We pay for every LLM call, so:
- **The API key lives only on the server,** in configuration or a secrets store, never in the frontend, the repository or logs.
- **Every LLM call costs money:** keep the deterministic-first principle strict, send only the text the task needs, and record token usage per request so cost per audit and per tailoring run is known.
- **Abuse protection is required before launch:** rate limits and size limits per user or IP, so nobody can run up the bill.
- **Provider choice is behind one interface** in the core, so the model or provider can be changed without touching the rest of the code.
- **Choose a provider whose API terms don't train on our data,** and check where it processes data (GDPR).

## Core principles

- **Never invent facts.** The app may reword, reorder, emphasize or trim, but every change must trace back to something in the original CV. Missing skills or numbers are reported as gaps or asked about, never made up.
- **Explain everything.** Every finding and every proposed change comes with a reason the user can read. The user accepts, rejects or edits each one.
- **Deterministic first, LLM second.** Anything that can be measured with plain code (page count, layout, missing sections, date formats, keyword coverage) is checked in code: it is free, fast and consistent. The LLM handles judgment calls (wording quality, relevance, rewriting).
- **Private by default.** A CV is personal data. Collect only what's needed, keep it only as long as needed, let users delete their data, never use it to train models, and design for GDPR from the start (the product will serve EU users).

## Feature 1: CV audit

The user uploads a PDF CV and gets an overall score plus a list of findings, grouped by category and sorted by severity (critical, warning, suggestion). Each finding says what is wrong, why it matters, where in the CV it is, and how to fix it.

### ATS compatibility (can a machine read it?)
- The PDF has real, extractable text (not a scanned image).
- Simple layout: single column, no tables, text boxes, or text inside images and graphics.
- Contact details in the main body, not only in the page header or footer.
- Standard section headings (Experience, Education, Skills...) that ATS software recognizes.
- Consistent, parseable dates (e.g. "Jan 2022 – Mar 2024").
- Common fonts, no unusual characters or icons standing in for words.

### Recruitment standards (will a recruiter like it?)
- Suitable length (usually 1–2 pages).
- Bullet points that start with action verbs and show results, quantified where the CV supports it.
- No first-person pronouns, consistent tense, no "responsible for..." filler.
- A short summary written for the target role.
- No gaps in contact info (email, phone, location, LinkedIn).
- Regional conventions: some norms differ by country (for example photos, date of birth, CV length), so these rules depend on a chosen target region.

Standards change over time, so the rules should live in a versioned, data-driven ruleset, not be scattered through the code.

## Feature 2: Job tailoring

The user pastes a job description. The app:
1. Extracts the job's requirements: must-have and nice-to-have skills, seniority, key responsibilities, keywords.
2. Matches them against the CV: covered, weakly covered (worded differently), or missing.
3. Proposes changes, each with the original text, the new text, the reason, which job requirement it serves, and the evidence in the original CV.
4. Shows a keyword-match score before and after.

## Output

After review, the app renders a clean, ATS-friendly PDF from the accepted changes using a standard template.

## Accounts and saved CVs (decided)

Users log in so their work is saved between visits. The point is to make applying to many jobs easy:
- **Master CV:** the user's main CV, uploaded once, with its latest audit.
- **Tailored versions:** one per job application, each linked to its job description and the changes the user accepted. The user can revisit, adjust and re-download any of them.
- **History:** a simple list of applications (job title, company, date, which CV version was used).

Requirements:
- **Use proven authentication, never hand-rolled:** a well-maintained auth library or identity provider, passwords (if used) hashed with Argon2, secure session cookies, rate-limited login.
- **Strict per-user data isolation:** every query for CVs, versions or results is scoped to the logged-in user.
- **GDPR rights built in:** users can download all their data and delete their account, which deletes their CVs and results for good. Stored CVs are encrypted at rest.
- **No CV contents in logs or analytics.**

### Trying without an account (decided)

A first CV audit works **without signing up**, because seeing real results is what convinces people to create an account.
- **Guests get the audit only.** Saving CVs, tailoring to a job and the application history need an account.
- **Guest CVs are not stored:** the server processes the upload, returns the audit and discards the file. If the guest signs up in the same visit, the app can offer to save that CV and audit to the new account.
- **Strict limits, since every audit costs us AI money:** a small number of guest audits per IP per day, file size and page limits, and bot protection that respects privacy (no tracking-based CAPTCHAs).
- **After the audit, invite sign-up** with a clear reason: "Save this CV and tailor it to a job".

## Open decisions

These are not decided yet. Don't build anything that locks one in without asking.

- **Login method:** email + password, passwordless email link, Google / LinkedIn sign-in, or a mix.
- **Retention:** how long inactive accounts and their CVs are kept.
- **Pricing:** free tier, subscription, pay per use.
- **Hosting:** where the backend runs, and in which region (EU hosting matters for GDPR).

## Not in scope for now

Cover letters, editing the original PDF in place, native desktop or mobile apps.
