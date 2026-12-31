import { expect, test, type Page } from '@playwright/test';

// This server loads the example medal set and the tournament fixtures (see playwright.config.ts)
const BASE = 'http://127.0.0.1:4174';
const PLAYER = 406407;

async function mockProfile(page: Page) {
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
}

test.describe('medals', () => {
	// Headless Chrome counts as a crawler, for which the server itself fetches the profile upstream
	test.use({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Gecko/20100101 Firefox/140.0' });

	test('the medals page lists every medal by category and hides secret ones', async ({ page }) => {
		await page.goto(`${BASE}/medals?view=list`);

		await expect(page.getByRole('heading', { level: 1, name: 'Medals' })).toBeVisible();
		await expect(page.getByRole('heading', { level: 2, name: 'Getting started' })).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Secret medal' })).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Example: hidden one' })).toHaveCount(0);
		const icon = page.locator('img[src="/api/medals/icons/example-square.svg"]').first();
		await expect(icon).toHaveJSProperty('naturalWidth', 64);
	});

	test('an icon shows its medal in its own category, and the view is part of the address', async ({
		page
	}) => {
		await page.goto(`${BASE}/medals`);

		// One medal is open from the start, to show what the icons do
		const text = page.getByRole('article');
		await expect(text).toHaveCount(1);
		await page.getByRole('button', { name: 'Example: riddle' }).click();
		await expect(text).toHaveCount(1);
		await expect(text).toContainText('Count down.');
		await expect(text).not.toContainText('exactly');

		// Locked secrets without a hint share one icon, which says how many they are
		await page.getByRole('button', { name: 'Secret medal' }).focus();
		await page.keyboard.press('Enter');
		await expect(text).toContainText('Still locked: 1');

		await page.getByRole('button', { name: 'List', exact: true }).click();
		await expect(page).toHaveURL(`${BASE}/medals?view=list`);
		await expect(text).not.toHaveCount(1);
		await page.getByRole('button', { name: 'Icons', exact: true }).click();
		await expect(page).toHaveURL(`${BASE}/medals`);
		await expect(text).toHaveCount(1);
	});

	test('a category can be folded away', async ({ page }) => {
		await page.goto(`${BASE}/medals?view=list`);

		const secret = page.getByRole('heading', { name: 'Secret medal' });
		const category = page.locator('details').filter({ has: secret });
		await expect(secret).toBeVisible();
		await category.locator('> summary').click();
		await expect(secret).toBeHidden();
	});

	test('a locked hinted medal keeps its condition closed until asked', async ({ page }) => {
		await page.goto(`${BASE}/medals?view=list`);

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
		await page.goto(`${BASE}/medals?view=list`);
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
		await page.goto(`${BASE}/medals?view=list&uid=${PLAYER}`);

		const card = page.getByRole('article').filter({ hasText: 'Example: the invitation' });
		await expect(card).toContainText('Earned by');
		const condition = card.getByText('Play in one tournament edition.');
		await expect(condition).toBeHidden();
		await card.locator('summary').click();
		await expect(condition).toBeVisible();
	});

	test('a player sees earned and locked medals, with a date for earned ones', async ({ page }) => {
		await page.goto(`${BASE}/medals?view=list&uid=${PLAYER}`);

		const earned = page.getByRole('article').filter({ hasText: 'Example: took part' });
		await expect(earned).toContainText('Earned by');
		const locked = page.getByRole('article').filter({ hasText: 'Secret medal' });
		await expect(locked).toContainText('Locked');
		// Other specs on this server may have earned this player more, so no exact count
		await expect(
			page.getByText(new RegExp(`Player #${PLAYER}\\s+·\\s+\\d of 6 earned`))
		).toBeVisible();
	});

	test('the profile has a medals tab linking to the full list', async ({ page }) => {
		await mockProfile(page);
		let asked = 0;
		page.on('request', (request) => {
			if (request.url().includes(`/api/users/${PLAYER}/medals`)) asked++;
		});

		await page.goto(`${BASE}/users/${PLAYER}`);
		const count = page.getByText(/\d of 6 earned/);
		await expect(count).toBeHidden();

		await page.getByRole('tab', { name: 'Medals' }).click();
		await expect(count).toBeVisible();
		expect(asked).toBe(1);

		await page.getByRole('link', { name: 'View all medals' }).click();
		await expect(page).toHaveURL(`${BASE}/medals?uid=${PLAYER}`);
	});

	test('profile medal icons open a card on hover, focus and tap', async ({ browser }) => {
		for (const hasTouch of [false, true]) {
			const context = await browser.newContext({
				hasTouch,
				viewport: hasTouch ? { width: 390, height: 844 } : { width: 1440, height: 900 },
				userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Gecko/20100101 Firefox/140.0'
			});
			const page = await context.newPage();
			await mockProfile(page);
			await page.goto(`${BASE}/users/${PLAYER}?tab=medals`);

			const earned = page.getByRole('button', { name: 'Example: took part' });
			const locked = page.getByRole('button', { name: 'Example: riddle (Locked)' });
			const card = page.getByRole('article');
			await expect(earned).toBeVisible();
			await expect(locked).toHaveCount(0);
			await expect(card).toHaveCount(0);

			if (hasTouch) await earned.tap();
			else await earned.hover();
			await expect(card).toContainText('Earned by');
			const box = await card.boundingBox();
			expect(box?.x).toBeGreaterThanOrEqual(0);
			expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(page.viewportSize()!.width);

			// Tapping or moving elsewhere closes it
			const heading = page.getByText(/\d of 6 earned/);
			if (hasTouch) await heading.tap();
			else await heading.hover();
			await expect(card).toHaveCount(0);

			await page.getByRole('button', { name: 'Show locked' }).click();
			await locked.focus();
			await expect(card).toContainText('Count down.');
			await expect(card).not.toContainText('exactly 321');
			await page.keyboard.press('Escape');
			await expect(card).toHaveCount(0);

			// An earned secret keeps its condition closed, reachable from the keyboard
			await page.getByRole('button', { name: 'Example: the invitation' }).focus();
			await page.keyboard.press('Tab');
			await expect(card.locator('summary')).toBeFocused();
			await page.keyboard.press('Enter');
			await expect(card.getByText('Play in one tournament edition.')).toBeVisible();
			await context.close();
		}
	});

	test('a scan bigger than the body limit is saved in parts', async ({ request }) => {
		const url = `${BASE}/api/users/900001/analytics`;
		const hashes = Array.from({ length: 27_000 }, (_, i) => i.toString(16).padStart(32, '0'));
		const bytes = Buffer.from(
			JSON.stringify({
				mode: 'quick',
				stats: {
					playCount: 1,
					maxCombo: 0,
					maxComboPlay: null,
					highestScore: null,
					grades: {},
					hits: { perfect: 0, geki: 0, good: 0, katu: 0, bad: 0, miss: 0 },
					mods: {},
					timeline: {},
					ppTimeline: [],
					mappers: {},
					artists: {},
					firstPlaces: [],
					duplicateHashes: 0
				},
				lastScoreId: 1,
				pagesFetched: 1,
				hashesTotal: hashes.length,
				hashesChecked: hashes.length,
				checkedHashes: hashes,
				rawPpPlays: [],
				bestScores: {},
				lastUpdated: 1
			})
		);
		// In one piece the server refuses it
		const whole = await request.post(url, { data: bytes });
		expect(whole.ok()).toBe(false);
		for (let part = 0; part < 3; part++) {
			const response = await request.post(`${url}?upload=${'a'.repeat(32)}&part=${part}&parts=3`, {
				headers: { 'Content-Type': 'application/octet-stream' },
				data: bytes.subarray(part * 400_000, (part + 1) * 400_000)
			});
			expect(response.status()).toBe(200);
		}
		expect((await (await request.get(url)).json()).hashesChecked).toBe(hashes.length);
	});

	test('the profile says when a scan could not be shared', async ({ page }) => {
		await mockProfile(page);
		await page.route('https://new.osudroid.moe/**', (route) =>
			route.fulfill({
				json: route.request().url().includes('order=sid')
					? [
							{
								id: 1,
								uid: PLAYER,
								hash: 'a'.repeat(32),
								score: 1,
								date: 1_600_000_000,
								mark: 'A',
								combo: 1,
								pp: 1,
								filename: 'a - b (c) [d]'
							}
						]
					: []
			})
		);
		await page.route(`**/api/users/${PLAYER}/analytics`, (route) =>
			route.fulfill({ status: route.request().method() === 'POST' ? 500 : 404, json: {} })
		);
		await page.goto(`${BASE}/users/${PLAYER}?tab=analytics`);

		await page.getByRole('button', { name: 'Quick Scan' }).filter({ visible: true }).click();
		await expect(
			page.getByRole('alert').filter({ hasText: 'could not be saved', visible: true })
		).toBeVisible();
	});

	test('French page, navigation link, sitemap and phone width', async ({ page, request }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto(`${BASE}/fr/medals?view=list&uid=${PLAYER}`);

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
