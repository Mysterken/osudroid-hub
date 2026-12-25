import { expect, test } from '@playwright/test';

// This server loads the example medal set and the tournament fixtures (see playwright.config.ts)
const BASE = 'http://127.0.0.1:4174';
const PLAYER = 406407;

test.describe('medals', () => {
	// Headless Chrome counts as a crawler, for which the server itself fetches the profile upstream
	test.use({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Gecko/20100101 Firefox/140.0' });

	test('the medals page lists every medal by category and hides secret ones', async ({ page }) => {
		await page.goto(`${BASE}/medals`);

		await expect(page.getByRole('heading', { level: 1, name: 'Medals' })).toBeVisible();
		await expect(page.getByRole('heading', { level: 2, name: 'Getting started' })).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Secret medal' })).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Example: hidden one' })).toHaveCount(0);
		const icon = page.locator('img[src="/api/medals/icons/example-square.svg"]').first();
		await expect(icon).toHaveJSProperty('naturalWidth', 64);
	});

	test('a category can be folded away', async ({ page }) => {
		await page.goto(`${BASE}/medals`);

		const secret = page.getByRole('heading', { name: 'Secret medal' });
		const category = page.locator('details').filter({ has: secret });
		await expect(secret).toBeVisible();
		await category.locator('> summary').click();
		await expect(secret).toBeHidden();
	});

	test('a locked hinted medal keeps its condition closed until asked', async ({ page }) => {
		await page.goto(`${BASE}/medals`);

		const card = page.getByRole('article').filter({ hasText: 'Example: warming up' });
		await expect(card).toContainText('Keep coming back.');
		const condition = card.getByText('Play 100 times.');
		await expect(condition).toBeHidden();
		// A native disclosure: it opens from the keyboard
		await card.locator('summary').press('Enter');
		await expect(condition).toBeVisible();
	});

	test('a locked secret shows its hint, and its condition never reaches the browser', async ({
		page,
		request
	}) => {
		await page.goto(`${BASE}/medals`);
		const card = page.getByRole('article').filter({ hasText: 'Example: riddle' });
		await expect(card).toContainText('Count down.');
		await expect(card.locator('summary')).toHaveCount(0);

		// The rendered page, the data for client-side navigation and the API
		for (const path of [
			'/medals',
			`/medals?uid=${PLAYER}`,
			'/medals/__data.json',
			`/api/users/${PLAYER}/medals`
		]) {
			const body = await (await request.get(`${BASE}${path}`)).text();
			expect(body, path).toContain('Example: riddle');
			expect(body, path).not.toContain('A combo of exactly');
			expect(body, path).not.toContain('example-teaser');
		}
		const locked = await (await request.get(`${BASE}/medals`)).text();
		expect(locked).not.toContain('Play in one tournament edition.');
	});

	test('an earned secret keeps its condition closed until asked', async ({ page }) => {
		await page.goto(`${BASE}/medals?uid=${PLAYER}`);

		const card = page.getByRole('article').filter({ hasText: 'Example: the invitation' });
		await expect(card).toContainText('Earned by');
		const condition = card.getByText('Play in one tournament edition.');
		await expect(condition).toBeHidden();
		await card.locator('summary').click();
		await expect(condition).toBeVisible();
	});

	test('a player sees earned and locked medals, with a date for earned ones', async ({ page }) => {
		await page.goto(`${BASE}/medals?uid=${PLAYER}`);

		const earned = page.getByRole('article').filter({ hasText: 'Example: took part' });
		await expect(earned).toContainText('Earned by');
		const locked = page.getByRole('article').filter({ hasText: 'Secret medal' });
		await expect(locked).toContainText('Locked');
		// Other specs on this server may have earned this player more, so no exact count
		await expect(
			page.getByText(new RegExp(`Player #${PLAYER}\\s+·\\s+\\d of 6 earned`))
		).toBeVisible();
	});

	test('the profile shows a medal card linking to the full list', async ({ page }) => {
		await page.route(`**/api/users/${PLAYER}`, (route) =>
			route.fulfill({
				json: {
					Source: 'api',
					UserId: PLAYER,
					Username: 'MedalTester',
					Region: 'FR',
					OverallPP: 1,
					OverallScore: 1,
					OverallAccuracy: 0.9,
					OverallPlaycount: 1,
					Top50Plays: [],
					Last50Scores: []
				}
			})
		);
		await page.route('https://new.osudroid.moe/**', (route) => route.abort());

		await page.goto(`${BASE}/users/${PLAYER}`);

		await expect(page.getByText(/\d of 6 earned/).first()).toBeVisible();

		// The card closes the profile, below every list of plays, on desktop and on a phone
		for (const size of [
			{ width: 1440, height: 900 },
			{ width: 390, height: 844 }
		]) {
			await page.setViewportSize(size);
			const top = async (name: string) => {
				const heading = page.getByRole('heading', { name }).filter({ visible: true });
				return (await heading.boundingBox())?.y ?? Number.NaN;
			};
			await expect.poll(async () => (await top('Medals')) > (await top('Recent Plays'))).toBe(true);
		}
		await page.getByRole('link', { name: 'View all medals' }).first().click();
		await expect(page).toHaveURL(`${BASE}/medals?uid=${PLAYER}`);
	});

	test('French page, navigation link, sitemap and phone width', async ({ page, request }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto(`${BASE}/fr/medals?uid=${PLAYER}`);

		await expect(page.getByRole('heading', { level: 1, name: 'Médailles' })).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Exemple : participation' })).toBeVisible();
		await expect(
			page.getByRole('navigation').getByRole('link', { name: 'Médailles' })
		).toHaveAttribute('href', '/fr/medals');
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect(overflow).toBeLessThanOrEqual(0);
		// The navigation buttons must leave room to type a name
		const search = await page.getByRole('searchbox').boundingBox();
		expect(search?.width).toBeGreaterThanOrEqual(80);

		const sitemap = await (await request.get(`${BASE}/sitemap.xml`)).text();
		expect(sitemap).toContain('/medals</loc>');
	});
});
