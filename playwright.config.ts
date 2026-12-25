import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
	testDir: './e2e',
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 2 : 0,
	workers: process.env.CI ? 2 : undefined,
	reporter: process.env.CI
		? [['github'], ['html', { open: 'never' }]]
		: [['list'], ['html', { open: 'never' }]],
	use: {
		baseURL: 'http://127.0.0.1:4173',
		trace: 'on-first-retry',
		screenshot: 'only-on-failure'
	},
	projects: [
		{
			name: 'chromium',
			use: { ...devices['Desktop Chrome'] }
		}
	],
	// Started in order: the second server reuses the build made by the first
	webServer: [
		{
			command:
				'pnpm run build && PORT=4173 HOST=127.0.0.1 TOURNAMENTS_DIR=.svelte-kit/e2e-empty-tournaments MEDALS_FILE=.svelte-kit/e2e-no-medals.json MEDALS_DB=.svelte-kit/e2e-no-medals.db node build',
			url: 'http://127.0.0.1:4173/api/health',
			reuseExistingServer: !process.env.CI,
			timeout: 120_000
		},
		{
			command:
				'rm -f .svelte-kit/e2e-medals.db* .svelte-kit/e2e-analytics.db* && PORT=4174 HOST=127.0.0.1 TOURNAMENTS_DIR=e2e/fixtures/tournaments MEDALS_FILE=examples/medals/medals.json MEDALS_DB=.svelte-kit/e2e-medals.db ANALYTICS_DB=.svelte-kit/e2e-analytics.db node build',
			url: 'http://127.0.0.1:4174/api/health',
			reuseExistingServer: !process.env.CI,
			timeout: 30_000
		}
	]
});
