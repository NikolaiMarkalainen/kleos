# Kleos

Audits your CV for ATS compatibility and recruitment standards, and tailors it to each job description, with a reason for every change.

- **Audit:** upload a PDF CV and see what applicant tracking systems (ATS) and recruiters will trip over.
- **Tailor:** paste a job ad to see how well your CV matches it, and review suggested rewrites one by one.
- **Finnish and English:** make a version of your CV in the other language, and a cover letter in both.
- **Skills in demand:** search current job ads for skills that would suit you, each with its source.
- **Edit on the page:** click any part of your CV and its fields open beside it. Each job and project has its own "Improve this with AI", which only uses what that entry says.
- **Profile:** say what you want your profile to bring out, and get one written from your whole CV and the job ad.
- **Projects from GitHub:** paste a link to a public project, or to your profile, and get a description written from what is in the repository. You check it before it goes in your CV.
- **Fill in the blanks:** Kleos asks about what the job wants and your CV doesn't show. It never makes facts up.

Kleos runs on your own computer and uses your own Claude subscription through [Claude Code](https://code.claude.com/docs/en/setup), so you don't need an API key. The AI steps send your CV, the job ad and the GitHub projects you pick to Anthropic; the audit runs entirely on your computer.

## Set up on your computer

These steps are for Ubuntu or Debian Linux.

### 1. Install what Kleos needs

| Tool | Version | Used for |
|---|---|---|
| [Rust](https://rustup.rs) | 1.94.1 or newer | the API server |
| [Node.js](https://nodejs.org) | 24.15 or newer in the 24 series, or 26 | the web app |
| Poppler (`pdftotext`) | any recent | reading PDFs |
| [Claude Code](https://code.claude.com/docs/en/setup) | any recent | the AI steps, with a paid Claude plan |

```bash
sudo apt install build-essential curl git poppler-utils
curl -fsSL https://claude.ai/install.sh | bash
```

### 2. Sign in to Claude

Run this once, follow the sign-in steps, then type `/exit`:

```bash
claude
```

### 3. Get the code

```bash
git clone https://github.com/NikolaiMarkalainen/kleos.git
cd kleos
```

### 4. Start the API server

From the `kleos` folder. The first start compiles everything, so it takes longer.

```bash
cargo run -p cv-adjuster-server
```

It is ready when it prints `CV Adjuster API listening on http://127.0.0.1:8787`.

### 5. Start the web app

In a second terminal, from the `kleos` folder:

```bash
cd frontend
npm ci
npm run dev
```

Open <http://localhost:5173>.

## Example

1. Choose **Upload your resume** and pick a PDF. The report appears right away.
2. Paste a job ad under **Applying for a job?** and choose **Tailor my resume**. Kleos sorts your CV into fields, then checks the match and suggests rewrites.
3. Answer the questions that apply to you, then choose **Update suggestions with my answers**.
4. Accept, edit or reject each rewrite, then choose **Print or save as PDF**.

Or do it in one request, with the job ad's text in `job.txt`:

```bash
curl -F "file=@cv.pdf;type=application/pdf" -F "jobDescription=<job.txt" http://127.0.0.1:8787/api/cv/tailor
```

The answer is one JSON object: `extraction` has the CV's contents, and `improvement` has the job match, the suggested rewrites and the questions.

## Settings

All optional. Copy `server/.env.example` to `server/.env` to change them. Git ignores `server/.env`; never commit it.

| Setting | Default | What it does |
|---|---|---|
| `CV_LLM_PROVIDER` | `claude-code` | `api` uses the Claude API instead, billed per use |
| `ANTHROPIC_API_KEY` | none | needed only for `api` |
| `CV_LLM_MODEL` | `sonnet` | the Claude model (`claude-opus-5-5` for `api`) |
| `CV_CLAUDE_BIN` | found automatically | path to the `claude` program |
| `CV_AI_REQUESTS_PER_HOUR` | `20` | limit on AI requests |

With `claude-code`, the server only runs on a local address. A personal Claude subscription must not be used to serve other people.

## If something doesn't work

- **"Claude Code isn't signed in":** run `claude` in a terminal and sign in.
- **"Claude Code isn't installed":** install it as in step 1, or set `CV_CLAUDE_BIN`.
- **Uploads fail with a server error:** check that `pdftotext -v` works.
- **`npm run dev` picks another port than 5173:** something else uses it. Stop that first, because the API only accepts the web app on ports 5173 and 4173.

## Tests

```bash
cargo test --workspace
cd frontend
npm test
npx playwright install chromium
npm run test:e2e
```

The tests use made-up AI answers, so they don't use your Claude plan.

## License

[MIT](LICENSE)
