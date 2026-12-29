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
async function mockProfile(page: Page, cover: Buffer | null, titles = ['Test Song'], pp = 100) {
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
				OverallPP: pp,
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

	test('long names wrap inside the card, and only a longer one makes it grow', async ({ page }) => {
		await page.setViewportSize({ width: 360, height: 800 });
		await mockProfile(page, null, [
			'Short',
			'A title which needs a second line on a phone',
			'残酷な天使のテーゼ 魂のルフラン 心よ原始に戻れ 甘き死よ来たれ '.repeat(3),
			'Supercalifragilisticexpialidocious'.repeat(3)
		]);

		const read = (row: string) =>
			page.locator(row).evaluateAll((all) =>
				all.map((card) => {
					const h3 = card.querySelector('h3')!;
					return {
						// Tall glyphs reach a pixel past a tight line without anything being cut
						cut: h3.scrollWidth > h3.clientWidth || h3.scrollHeight > h3.clientHeight + 2,
						size: parseFloat(getComputedStyle(h3).fontSize),
						lines: Math.round(h3.clientHeight / parseFloat(getComputedStyle(h3).lineHeight)),
						height: Math.round(card.getBoundingClientRect().height)
					};
				})
			);

		await page.goto(`/users/${PLAYER}`);
		await expect(page.locator('.top-play')).toHaveCount(4);
		const cards = await read('.top-play');
		expect(cards.map((card) => card.cut)).toEqual([false, false, false, false]);
		expect(cards[0]).toMatchObject({ size: 15, lines: 1, height: 102 });
		// Two lines at the normal size fit in the default height
		expect(cards[1]).toMatchObject({ size: 15, lines: 2, height: 102 });
		// Too long even when smaller: full size, and the card grows
		for (const long of cards.slice(2)) {
			expect(long.size).toBe(15);
			expect(long.height).toBeGreaterThan(102);
		}

		// A wider card keeps its own default height
		await page.setViewportSize({ width: 1280, height: 800 });
		expect((await read('.top-play'))[0].height).toBe(120);

		await page.setViewportSize({ width: 360, height: 800 });
		await page.goto(`/users/${PLAYER}?tab=recent`);
		await expect(page.locator('.recent-play')).toHaveCount(4);
		const rows = await read('.recent-play');
		expect(rows.map((row) => row.cut)).toEqual([false, false, false, false]);
		expect(rows[0].height).toBe(92);
		const sideways = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect(sideways).toBe(0);
	});

	test('the cover is as wide as its card where it used to leave a gap', async ({ page }) => {
		await page.setViewportSize({ width: 678, height: 900 });
		await mockProfile(page, DARK_PIXEL);
		await page.goto(`/users/${PLAYER}`);
		const cover = page.getByTestId('cover-strip');
		await expect(cover).toBeVisible();

		const card = await page.locator('.player-card').evaluate((e) => e.clientWidth);
		expect((await cover.boundingBox())!.width).toBe(card);
	});

	test('top plays stand in one column on a tablet, five at first', async ({ page }) => {
		await page.setViewportSize({ width: 820, height: 1180 });
		await mockProfile(page, null, ['One', 'Two', 'Three', 'Four', 'Five', 'Six']);
		await page.goto(`/users/${PLAYER}`);
		const cards = page.locator('.top-play:visible');
		await expect(cards).toHaveCount(5);

		const boxes = await cards.evaluateAll((all) =>
			all.map((card) => card.getBoundingClientRect().toJSON())
		);
		expect(new Set(boxes.map((box) => box.x)).size).toBe(1);
		expect(new Set(boxes.map((box) => box.y)).size).toBe(5);
		expect(boxes.map((box) => box.height)).toEqual([120, 120, 120, 120, 120]);
	});

	test('tournaments are listed newest first, played and staff apart', async ({ page }) => {
		const event = (name: string, kind: 'player' | 'staff', startDate: string) => ({
			slug: name.toLowerCase().replaceAll(' ', '-'),
			name,
			shortName: name,
			year: Number(startDate.slice(0, 4)),
			startDate,
			format: 'team',
			kind
		});
		await mockProfile(page, null);
		await page.route(`**/api/users/${PLAYER}/tournaments**`, (route) =>
			route.fulfill({
				json: {
					tournaments: [
						event('Old Cup', 'player', '2019-05-01'),
						event('Old Staff', 'staff', '2018-01-01'),
						event('New Cup', 'player', '2025-05-01'),
						event('New Staff', 'staff', '2026-01-01'),
						event('Middle Cup', 'player', '2022-05-01')
					]
				}
			})
		);
		await page.goto(`/users/${PLAYER}?tab=tournaments`);

		const names = page.getByRole('tabpanel').getByText(/^(Old|Middle|New) (Cup|Staff)$/);
		await expect(names).toHaveText(['New Cup', 'Middle Cup', 'Old Cup', 'New Staff', 'Old Staff']);
	});

	test('the estimated pp waits behind a placeholder, then appears', async ({ page }) => {
		await mockProfile(page, null, ['Test Song'], 0);
		let answer = () => {};
		const asked = new Promise<void>((resolve) => (answer = resolve));
		await page.route(`**/api/users/${PLAYER}/simulated-pp`, async (route) => {
			await asked;
			await route.fulfill({ json: { simulatedPP: 1234 } });
		});
		await page.goto(`/users/${PLAYER}`);

		const performance = page.getByTestId('performance');
		await expect(performance).toContainText('Loading estimated performance');
		// The estimate from the top plays alone is never shown
		await expect(performance).not.toContainText('100pp');
		const before = await performance.boundingBox();

		answer();
		await expect(performance).toHaveText('1,234pp');
		const after = await performance.boundingBox();
		expect([after!.y, after!.height]).toEqual([before!.y, before!.height]);
	});

	test('a failed pp estimate shows a dash, not a low figure', async ({ page }) => {
		await mockProfile(page, null, ['Test Song'], 0);
		await page.route(`**/api/users/${PLAYER}/simulated-pp`, (route) =>
			route.fulfill({ status: 500, json: {} })
		);
		await page.goto(`/users/${PLAYER}`);

		const performance = page.getByTestId('performance');
		await expect(performance).toContainText('—');
		await expect(performance).toContainText('Estimated performance is not available');
		await expect(performance).not.toContainText('pp');
	});
});
