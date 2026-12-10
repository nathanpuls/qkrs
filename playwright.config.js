import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
    testDir: 'tests',
    testMatch: '**/*.spec.js',
    workers: 1,
    timeout: 45_000,
    use: {
        ...(process.env.QKRS_TEST_IPHONE === '1' ? devices['iPhone 15'] : {}),
        ...(process.env.QKRS_TEST_CHROME === '1' ? { channel: 'chrome' } : {}),
        baseURL: 'http://127.0.0.1:5173',
        trace: 'retain-on-failure'
    },
    webServer: {
        command: 'PUBLIC_QKRS_EMULATORS=1 npm run dev -- --host 127.0.0.1 --strictPort',
        url: 'http://127.0.0.1:5173',
        reuseExistingServer: false
    }
});
