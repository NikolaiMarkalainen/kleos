import { defineConfig, devices } from '@playwright/test'

const PORT = 5173
/** The Rust web API (server/ in the repo root). Its default address. */
const API_PORT = 8787

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: `npm run dev -- --port ${PORT} --strictPort`,
      url: `http://localhost:${PORT}`,
      reuseExistingServer: !process.env.CI,
    },
    {
      // Needs Rust (cargo) and Poppler's pdftotext. The first run compiles the server.
      command: 'bash -c "source ~/.cargo/env 2>/dev/null; cargo run -q -p cv-adjuster-server"',
      cwd: '..',
      port: API_PORT,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
  ],
})
