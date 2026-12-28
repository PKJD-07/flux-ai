// Browser tests: the built website and the real backend, with a test sign-in and a fake AI.
import { defineConfig } from '@playwright/test';

// The backend's own Python. On GitHub it is simply "python"
const python = process.env.E2E_PYTHON || (process.platform === 'win32' ? 'venv\\Scripts\\python.exe' : 'python');
const BACKEND = 'http://127.0.0.1:8100';

export default defineConfig({
  testDir: './e2e',
  testMatch: '*.e2e.ts',
  timeout: 120_000,
  expect: { timeout: 30_000 }, // from a laptop, the test database is far away
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    channel: 'chrome', // the Chrome already installed, so nothing is downloaded
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: `${python} -m tests.e2e_server`,
      cwd: '../backend',
      env: { APP_ENV: 'development' },
      url: `${BACKEND}/health`,
      timeout: 120_000,
    },
    {
      command: 'npm run build && npm run preview -- --port 4173 --strictPort',
      env: { API_PROXY: BACKEND },
      url: 'http://localhost:4173',
      timeout: 180_000,
    },
  ],
});
