/// <reference types="vite/client" />

interface ImportMetaEnv {
  /**
   * Base URL of the Kleos web API, e.g. `http://127.0.0.1:8787`. Public, not a secret:
   * every `VITE_*` value is bundled into the JavaScript visitors download.
   */
  readonly VITE_API_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
