import { defineConfig, devices } from '@playwright/test'

/** Runs the real application: the API on Postgres, and the built interface in front of it. */
export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: process.env.BASE_URL ?? 'http://localhost:5181',
    // PW_CHANNEL=chrome uses the installed Chrome instead of downloading a browser.
    channel: process.env.PW_CHANNEL,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'], channel: process.env.PW_CHANNEL } },
  ],
  webServer: process.env.BASE_URL
    ? undefined
    : [
        {
          command: 'uv run alembic upgrade head && uv run uvicorn clausebound.api.app:app --port 8011',
          cwd: '../backend',
          url: 'http://localhost:8011/api/health',
          env: { CLAUSEBOUND_SESSIONS_PER_HOUR: '500' },
        },
        {
          command: 'pnpm exec vite build && pnpm exec vite preview',
          url: 'http://localhost:5181',
          env: { API_URL: 'http://localhost:8011', VITE_SITE_URL: 'http://localhost:5181' },
        },
      ],
})
