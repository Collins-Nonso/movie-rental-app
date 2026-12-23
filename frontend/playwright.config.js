import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  workers: 1,
  timeout: 60000,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5174',
    browserName: 'chromium',
    viewport: { width: 1440, height: 900 },
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {},
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run dev -- --port 5174',
    env: { VITE_API_BASE_URL: '/api/v1', VITE_OPAY_SANDBOX_ENABLED: 'true', VITE_OPAY_CHECKOUT_ORIGINS: 'https://sandbox-cashier.example.test' },
    url: 'http://localhost:5174',
    reuseExistingServer: false,
    timeout: 60000,
  },
});
