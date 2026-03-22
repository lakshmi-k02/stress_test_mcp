import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.BASE_URL ?? 'https://next.makeopinion.com/';
const reportTimestamp = process.env.PLAYWRIGHT_REPORT_STAMP ?? new Date().toISOString().replace(/[:.]/g, '-');
const reportsRoot = path.resolve(__dirname, 'reports');
const htmlReportFolder = path.join(reportsRoot, 'html', reportTimestamp);
const businessReportFolder = path.join(reportsRoot, 'business', reportTimestamp);
const jsonReportFile = path.join(reportsRoot, 'results', `${reportTimestamp}.json`);

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [
    ['list'],
    ['./reporters/businessReporter.ts', { outputFolder: businessReportFolder }],
    ['html', { outputFolder: htmlReportFolder, open: 'never' }],
    ['json', { outputFile: jsonReportFile }]
  ],
  timeout: 10 * 60 * 1000,
  expect: {
    timeout: 15_000
  },
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    headless: false,
    viewport: { width: 1600, height: 1000 }
  },
  outputDir: 'test-results',
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] }
    }
  ]
});
