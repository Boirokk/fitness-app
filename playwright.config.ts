import { defineConfig, devices } from '@playwright/test';

const port = 8099;
/** Runs against the built app with a throwaway data folder. Build first: npm run build */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45_000,
  workers: 1,
  reporter: 'list',
  use: { baseURL: `http://localhost:${port}`, launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {} },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'rm -rf .e2e && node server/index.ts',
    url: `http://localhost:${port}/api/health`,
    env: { PORT: String(port), DATA_DIR: '.e2e/data', BACKUP_DIR: '.e2e/backups', LOG_LEVEL: 'warn' },
  },
});
