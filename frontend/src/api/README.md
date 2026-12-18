Backend calls, all in one place, so the transport can change without touching screens.

- `client.ts`: base URL (`VITE_API_URL`, default `http://127.0.0.1:8787`), `requestJson()` and `ApiError`.
- `upload.ts`: `postPdf()`, the shared PDF upload (size check, multipart field, error codes).
- `pdf.ts`: `parsePdf(file)` for `POST /api/pdf/parse` (text and layout).
- `cv.ts`: `checkSections(file)` for `POST /api/cv/sections` (sections and suggestions).

No secrets here: anything in `VITE_*` ships to every visitor. Calls that need a key go through the backend.
