import { expect, test, type Page } from '@playwright/test';

const PLAYER = 515151;
const WHITE_PIXEL = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC',
	'base64'
);
const DARK_PIXEL = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMQEREBAAB8AD2SgCfbAAAAAElFTkSuQmCC',
	'base64'
);

/** A player with one play for each title; `cover` null means they have none. */
async function mockProfile(page: Page, cover: Buffer | null, titles = ['Test Song']) {
	const plays = titles.map((title, i) => ({
		Filename: `Test Artist - ${title} (Mapper) [Insane].osu`,
		Mods: ['HD'],
		MapScore: 1,
		MapCombo: 1,
		MapRank: 'S',
		MapMiss: 0,
		MapAccuracy: 0.99,
		MapPP: 100,
		PlayedDate: '2026-01-15T12:00:00.000Z',
		Hash: String(i).repeat(32),
		ScoreId: i + 1
	}));
	await page.route('https://new.osudroid.moe/**', (route) =>
		cover && route.request().url().includes('/banner/')
			? route.fulfill({
					contentType: 'image/png',
					headers: { 'Access-Control-Allow-Origin': '*' },
					body: cover
				})
			: route.abort()
	);
	await page.route('**/api/beatmaps', (route) => route.fulfill({ json: [] }));
	await page.route(`**/api/users/${PLAYER}`, (route) =>
		route.fulfill({
			json: {
				Source: 'api',
				UserId: PLAYER,
				Username: 'TabTester',
				Region: 'fr',
				BannerHash: cover ? 'abc' : null,
				OverallPP: 100,
				OverallScore: 1,
				OverallAccuracy: 0.99,
				OverallPlaycount: 1,
				Top50Plays: plays,
				Last50Scores: plays
			}
		})
	);
}

test.describe('player profile', () => {
	// Headless Chrome counts as a crawler, for which the server itself fetches the profile upstream
	test.use({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Gecko/20100101 Firefox/140.0' });

	test('the open tab is in the address, and Back returns to the previous one', async ({ page }) => {
		await mockProfile(page, null);
		await page.goto(`/users/${PLAYER}`);
		const tab = (name: string) => page.getByRole('tab', { name });
		await expect(tab('Scores')).toHaveAttribute('aria-selected', 'true');
		await expect(page.locator('.top-play')).toBeVisible();

		await page.getByRole('button', { name: 'Recent' }).click();
		await expect(page).toHaveURL(/\?tab=recent$/);
		await expect(page.locator('.recent-play')).toBeVisible();

		await tab('Analytics').click();
		await expect(page).toHaveURL(/\?tab=analytics$/);
		await expect(tab('Analytics')).toHaveAttribute('aria-selected', 'true');

		await page.goBack();
		await expect(page).toHaveURL(/\?tab=recent$/);
		await expect(page.locator('.recent-play')).toBeVisible();
		await page.goBack();
		await expect(page).toHaveURL(new RegExp(`/users/${PLAYER}$`));
		await expect(page.locator('.top-play')).toBeVisible();

		// A shared address opens that view
		await page.goto(`/users/${PLAYER}?tab=analytics`);
		await expect(tab('Analytics')).toHaveAttribute('aria-selected', 'true');
		// An unknown one opens the page as usual
		await page.goto(`/users/${PLAYER}?tab=nonsense`);
		await expect(tab('Scores')).toHaveAttribute('aria-selected', 'true');
	});

	test('tabs work from the keyboard', async ({ page }) => {
		await mockProfile(page, null);
		await page.goto(`/users/${PLAYER}`);
		const scores = page.getByRole('tab', { name: 'Scores' });
		const analytics = page.getByRole('tab', { name: 'Analytics' });
		await expect(page.locator('.top-play')).toBeVisible();

		await scores.focus();
		await page.keyboard.press('ArrowRight');
		await expect(analytics).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(page).toHaveURL(/\?tab=analytics$/);
		await expect(analytics).toHaveAttribute('aria-selected', 'true');
		await expect(analytics).toBeFocused();
		await page.keyboard.press('Home');
		await expect(scores).toBeFocused();
		await page.keyboard.press('Space');
		await expect(scores).toHaveAttribute('aria-selected', 'true');
	});

	test('a player without a cover gets the plain card', async ({ page }) => {
		await mockProfile(page, null);
		await page.goto(`/users/${PLAYER}`);

		await expect(page.locator('.player-card')).toBeVisible();
		await expect(page.getByTestId('cover-strip')).toHaveCount(0);
		await expect(page.getByTestId('cover-shade')).toHaveCount(0);
		await expect(page.locator('.player-card')).toContainText('France');
	});

	for (const { name, cover, shade } of [
		{ name: 'dark', cover: DARK_PIXEL, shade: '0.5' },
		{ name: 'light', cover: WHITE_PIXEL, shade: '0.72' }
	]) {
		test(`a ${name} cover gets the matching dark layer`, async ({ page }) => {
			await mockProfile(page, cover);
			await page.goto(`/users/${PLAYER}`);

			await expect(page.getByTestId('cover-strip')).toBeVisible();
			await expect(page.getByTestId('cover-shade')).toHaveCSS('opacity', shade);
		});
	}

	test('a long name shrinks, then wraps, and is never cut', async ({ page }) => {
		await page.setViewportSize({ width: 360, height: 800 });
		const long = [
			'残酷な天使のテーゼ 魂のルフラン 心よ原始に戻れ 甘き死よ来たれ',
			'Supercalifragilisticexpialidocious'.repeat(3)
		];

		// The second title of each list is just too long for its box at full size
		for (const [view, row, snug] of [
			['', '.top-play', 'A title which only just needs more room'],
			['?tab=recent', '.recent-play', 'A name which needs a bit of room']
		]) {
			await mockProfile(page, null, ['Short', snug, ...long]);
			await page.goto(`/users/${PLAYER}${view}`);
			await expect(page.locator(row)).toHaveCount(4);
			const titles = await page.locator(`${row} h3`).evaluateAll((all) =>
				all.map((h3) => ({
					cut: h3.scrollWidth > h3.clientWidth || h3.scrollHeight > h3.clientHeight,
					size: parseFloat(getComputedStyle(h3).fontSize),
					lines: Math.round(h3.clientHeight / parseFloat(getComputedStyle(h3).lineHeight))
				}))
			);
			expect(titles.map((title) => title.cut)).toEqual([false, false, false, false]);
			expect(titles[0]).toMatchObject({ size: 15, lines: 1 });
			expect(titles[1].size).toBeLessThan(15);
			expect(titles[1].size).toBeGreaterThan(13);
			expect(titles[1].lines).toBe(1);
			for (const long of titles.slice(2)) {
				expect(long.size).toBe(13);
				expect(long.lines).toBeGreaterThan(1);
			}
			const sideways = await page.evaluate(
				() => document.documentElement.scrollWidth - document.documentElement.clientWidth
			);
			expect(sideways).toBe(0);
		}
	});
});
