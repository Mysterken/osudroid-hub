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
async function mockProfile(
	page: Page,
	cover: Buffer | null,
	titles = ['Test Song'],
	pp = 100,
	{ source = 'api', mapPP = [] as number[], mods = ['HD'] } = {}
) {
	const plays = titles.map((title, i) => ({
		Filename: `Test Artist - ${title} (Mapper) [Insane].osu`,
		Mods: mods,
		MapScore: 1,
		MapCombo: 1,
		MapRank: 'S',
		MapMiss: 0,
		MapAccuracy: 0.99,
		MapPP: mapPP[i] ?? 100,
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
				Source: source,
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
		// Two lines, a little smaller, fit in the default height
		expect(cards[1]).toMatchObject({ size: 13.5, lines: 2, height: 102 });
		// Too long for two lines: the card grows
		for (const long of cards.slice(2)) {
			expect(long.size).toBe(13.5);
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
		// Two lines of title fit too, with the difficulty on its own line
		expect(rows[1].height).toBe(92);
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

	// How far the middle of the accuracy and pp stands from the middle of its row
	const figures = (page: Page) =>
		page.locator('.recent-play').evaluateAll((rows) =>
			rows.map((row) => {
				const box = row.getBoundingClientRect();
				// The band of a narrow row and the column of a wide one; one of them is hidden
				const pair = [...row.querySelectorAll('.figures')].find((e) => e.getClientRects().length)!;
				const shown = [...pair.children].map((child) => child.getBoundingClientRect());
				const top = shown[0].top;
				const bottom = shown.at(-1)!.bottom;
				return {
					text: [...pair.children].map((child) => child.textContent!.trim()),
					off: Math.abs((top + bottom) / 2 - (box.top + box.bottom) / 2),
					height: Math.round(box.height)
				};
			})
		);

	for (const mods of [['HD'], []]) {
		test(`a wide recent row centres accuracy and pp, with ${mods.length} mods`, async ({
			page
		}) => {
			await page.setViewportSize({ width: 1280, height: 900 });
			const titles = ['Ranked', 'Not ranked', 'A long title which makes the row grow '.repeat(4)];
			await mockProfile(page, null, titles, 100, { mapPP: [123.6, 0, 0], mods });
			await page.goto(`/users/${PLAYER}?tab=recent`);
			await expect(page.locator('.recent-play')).toHaveCount(3);

			const rows = await figures(page);
			expect(rows.map((row) => row.text)).toEqual([['99.00%', '124pp'], ['99.00%'], ['99.00%']]);
			for (const row of rows) expect(row.off).toBeLessThanOrEqual(1);
			// The pp does not change the height of a row
			expect(rows[1].height).toBe(rows[0].height);
			await expect(page.locator('.recent-play').nth(1)).not.toContainText(/pp|Unranked|—/);
		});
	}

	test('a phone row has accuracy and pp on its band, and the accuracy alone without pp', async ({
		page
	}) => {
		await page.setViewportSize({ width: 390, height: 900 });
		await mockProfile(page, null, ['Ranked', 'Not ranked'], 100, { mapPP: [123.6, 0] });
		await page.goto(`/users/${PLAYER}?tab=recent`);
		const rows = page.locator('.recent-play');
		await expect(rows).toHaveCount(2);

		await expect(rows.nth(0).locator('.band .figures > *')).toHaveText(['99.00%', '124pp']);
		await expect(rows.nth(1).locator('.band .figures > *')).toHaveText(['99.00%']);
		for (const row of await rows.all()) {
			const band = (await row.locator('.band').boundingBox())!;
			const last = (await row.locator('.band .figures > :last-child').boundingBox())!;
			// Right-aligned, 8px from the edge, whether or not the pp is there
			expect(Math.round(band.x + band.width - (last.x + last.width))).toBe(8);
			expect((await row.boundingBox())!.height).toBe(92);
			expect(band.height).toBe(25);
		}
	});

	test('a phone row has its score beside artist and difficulty, clear of them and of the band', async ({
		page
	}) => {
		await page.setViewportSize({ width: 360, height: 800 });
		await mockProfile(page, null, ['A title which needs a second line on a phone']);
		await page.goto(`/users/${PLAYER}?tab=recent`);
		const row = page.locator('.recent-play');
		const score = row.locator('.score:visible');
		await expect(score).toHaveText(/1\s*1x \/ 0 miss/);

		const box = (await score.boundingBox())!;
		const band = (await row.locator('.band').boundingBox())!;
		expect(band.y - (box.y + box.height)).toBeGreaterThanOrEqual(2);
		for (const name of ['h3', '.date', '.artist', '.difficulty']) {
			const other = (await row.locator(name).boundingBox())!;
			const apart = other.x + other.width <= box.x || other.y + other.height <= box.y;
			expect(apart, name).toBe(true);
		}
		expect((await row.boundingBox())!.height).toBe(92);
	});

	test('recent rows show no pp when the page was read from the website', async ({ page }) => {
		await mockProfile(page, null, ['Test Song'], 100, { source: 'scraper' });
		await page.goto(`/users/${PLAYER}?tab=recent`);
		await expect(page.locator('.recent-play')).toBeVisible();

		expect((await figures(page))[0].text).toEqual(['99.00%']);
	});

	test('mod icons never touch, even crowded on a phone', async ({ page }) => {
		await page.setViewportSize({ width: 360, height: 800 });
		await mockProfile(page, null, ['A title which needs a second line on a phone'], 100, {
			mods: ['HD', 'HR', 'DT', 'FL', 'x1.55']
		});

		for (const [address, row] of [
			[`/users/${PLAYER}`, '.top-play'],
			[`/users/${PLAYER}?tab=recent`, '.recent-play']
		]) {
			await page.goto(address);
			await expect(page.locator(`${row} .mods:visible`)).toBeVisible();
			const boxes = await page
				.locator(`${row} .mods:visible > *`)
				.evaluateAll((all) => all.map((mod) => mod.getBoundingClientRect().toJSON()));
			expect(boxes).toHaveLength(5);
			for (let i = 1; i < boxes.length; i++) {
				expect(boxes[i].left - boxes[i - 1].right).toBeGreaterThanOrEqual(1.9);
			}
		}
	});

	const CROWDED = ['HD', 'HR', 'DT', 'FL', 'x1.55'];

	test('a phone card has its score on the artwork, clear of the names', async ({ page }) => {
		await page.setViewportSize({ width: 360, height: 800 });
		await mockProfile(page, null, ['A title which needs a second line on a phone']);
		await page.goto(`/users/${PLAYER}`);
		const card = page.locator('.top-play');
		const score = card.locator('.score:visible');
		await expect(score).toHaveText(/1\s*1x \/ 0 miss/);

		const box = (await score.boundingBox())!;
		const strip = (await card.locator('.strip').boundingBox())!;
		expect(box.y + box.height).toBeLessThanOrEqual(strip.y);
		for (const name of ['h3', '.artist', '.difficulty']) {
			const other = (await card.locator(name).boundingBox())!;
			const apart =
				other.x + other.width <= box.x ||
				other.y + other.height <= box.y ||
				box.y + box.height <= other.y;
			expect(apart, name).toBe(true);
		}
	});

	for (const { address, row, line, icon, height } of [
		{ address: '', row: '.top-play', line: '.strip', icon: 27, height: 30 },
		{ address: '?tab=recent', row: '.recent-play', line: '.band', icon: 26, height: 25 }
	]) {
		test(`the ${line.slice(1)} holds four mods and a speed box on one line at 360px`, async ({
			page
		}) => {
			await page.setViewportSize({ width: 360, height: 800 });
			await mockProfile(page, null, ['Test Song'], 100, { mods: CROWDED });
			await page.goto(`/users/${PLAYER}${address}`);
			const strip = page.locator(`${row} ${line}`);
			await expect(strip).toBeVisible();

			expect((await strip.boundingBox())!.height).toBe(height);
			const icons = await strip
				.locator('img')
				.evaluateAll((all) => all.map((img) => Math.round(img.getBoundingClientRect().width)));
			expect(icons).toEqual([icon, icon, icon, icon]);
			expect(await strip.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
			await expect(strip.locator('.accuracy')).toHaveText('99.00%');
			await expect(strip.locator('.pp')).toHaveText('100pp');
		});
	}

	for (const { prefix, day, full } of [
		{ prefix: '', day: 'Jan 15', full: /Jan 15, 2026/ },
		{ prefix: '/fr', day: '15 janv.', full: /15 janv\. 2026/ }
	]) {
		test(`a phone row dates a play "${day}", with the full date for screen readers`, async ({
			page
		}) => {
			await page.setViewportSize({ width: 390, height: 800 });
			await mockProfile(page, null);
			await page.goto(`${prefix}/users/${PLAYER}?tab=recent`);
			const date = page.locator('.recent-play .date');

			await expect(date.locator('[aria-hidden]')).toHaveText(day);
			await expect(date.locator('.sr-only')).toHaveText(full);
		});
	}
});
