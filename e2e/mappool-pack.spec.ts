import { expect, test } from '@playwright/test';

// Served from e2e/fixtures/tournaments: two invented rounds with a pack, one with a long name
test.use({ baseURL: 'http://127.0.0.1:4174' });

const PATH = '/tournaments/plain-ladder?tab=mappools';

for (const [locale, prefix, download] of [
	['English', '', 'Download Mappool Pack'],
	['French', '/fr', 'Télécharger le pack du mappool']
]) {
	for (const width of [360, 412]) {
		test(`round names stay whole beside the pack button at ${width} px in ${locale}`, async ({
			page,
			context
		}) => {
			await context.route('https://example.com/**', (route) => route.fulfill({ body: 'pack' }));
			await page.setViewportSize({ width, height: 800 });
			await page.goto(prefix + PATH);
			await page.waitForLoadState('networkidle');

			const names = page.getByRole('main').locator('section h3');
			await expect(names).toHaveCount(2);
			for (const name of await names.all()) {
				expect(await name.evaluate((h) => h.scrollWidth - h.clientWidth)).toBeLessThanOrEqual(0);
			}
			expect(
				await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
			).toBeLessThanOrEqual(0);

			const toggle = page.getByRole('button', { name: /Extraordinarily/ });
			await expect(toggle).toHaveAttribute('aria-expanded', 'false');
			const popup = context.waitForEvent('page');
			await page.getByRole('link', { name: download }).last().click();
			await expect(await popup).toHaveURL('https://example.com/pack-2.zip');
			await expect(toggle).toHaveAttribute('aria-expanded', 'false');
		});
	}
}

test('keeps a short round name and its pack button on one line on desktop', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	await page.goto(PATH);

	const header = page.getByRole('main').locator('section header').first();
	const name = (await header.locator('h3').boundingBox())!;
	const button = (await header.getByRole('link').boundingBox())!;
	expect(button.y).toBeLessThan(name.y + name.height);
	expect(button.x).toBeGreaterThan(name.x + name.width);
});
