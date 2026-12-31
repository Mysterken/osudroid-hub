import { expect, test, type Page } from '@playwright/test';

// Tiny 1x1 transparent PNG so avatar/banner <img> elements load deterministically offline
const TINY_PNG = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
	'base64'
);

async function mockExternalMedia(page: Page): Promise<void> {
	await page.route(
		/^https:\/\/(new\.osudroid\.moe\/api2\/frontend\/(avatar|banner)|(?:assets|b)\.ppy\.sh)\//,
		(route) =>
			route.fulfill({
				status: 200,
				contentType: 'image/png',
				body: TINY_PNG
			})
	);
}

test.describe('osudroid-hub smoke suite', () => {
	test('health endpoint returns ok and home page renders hero and navigation', async ({
		page,
		request
	}) => {
		const healthRes = await request.get('/api/health');
		expect(healthRes.status()).toBe(200);
		const healthBody = await healthRes.json();
		expect(healthBody).toEqual({ status: 'ok' });

		await page.goto('/');

		await expect(page).toHaveTitle('osu!droid Hub');
		await expect(page.getByRole('heading', { level: 1, name: 'osu!droid Hub' })).toBeVisible();

		const nav = page.getByRole('navigation', { name: 'Site sections' });
		for (const name of ['Leaderboard', 'Tournaments', 'Medals']) {
			await expect(nav.getByRole('link', { name })).toHaveAttribute(
				'href',
				`/${name.toLowerCase()}`
			);
		}
		// This server has no tournaments, and no panel stands in for them
		await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Top players']);

		await expect(page.getByRole('contentinfo')).toBeVisible();
	});

	test('global leaderboard renders mocked players and updates filters via URL', async ({
		page
	}) => {
		await page.route('**/api/leaderboard?*', async (route) => {
			const url = new URL(route.request().url());
			const type = url.searchParams.get('type') ?? 'pp';
			const country = url.searchParams.get('country') ?? 'all';

			// The first three have cards of their own, above the table
			const podium = ['One', 'Two', 'Three'].map((name, i) => ({
				userId: i + 1,
				username: `Podium${name}`,
				country: 'US',
				pp: 9000 - i,
				score: 1_000_000_000 - i,
				accuracy: 0.99,
				playcount: 10
			}));
			const players =
				type === 'score' && country === 'FR'
					? [
							{
								userId: 77,
								username: 'FrenchScoreAce',
								country: 'FR',
								pp: 900,
								score: 999_000_000,
								accuracy: 0.9912,
								playcount: 420
							}
						]
					: [
							{
								userId: 11,
								username: 'MockTopPlayer',
								country: 'US',
								pp: 2500.4,
								score: 500_000_000,
								accuracy: 0.985,
								playcount: 310
							}
						];

			await route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({ players: [...podium, ...players], totalPages: 3 })
			});
		});

		await page.goto('/leaderboard');

		await expect(page.getByRole('heading', { level: 1, name: 'Leaderboard' })).toBeVisible();
		await expect(page.locator('table tbody')).toContainText('MockTopPlayer');

		await expect(page.locator('main ol li')).toHaveCount(3);
		await page.getByRole('button', { name: 'Score' }).click();
		await expect(page.getByRole('button', { name: 'Score' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
		await page.locator('#country-filter').selectOption('FR');

		await expect(page).toHaveURL(/type=score/);
		await expect(page).toHaveURL(/country=FR/);
		await expect(page.locator('table tbody')).toContainText('FrenchScoreAce');

		await page.getByRole('button', { name: 'Next' }).click();
		await expect(page).toHaveURL(/page=2/);
		await expect(page.locator('#page')).toHaveValue('2');
		await expect(page.locator('main ol li')).toHaveCount(0);
		await expect(page.locator('table tbody')).toContainText('#51');
	});

	test('player profile renders mocked user data and runs deterministic quick analytics scan', async ({
		page
	}) => {
		await mockExternalMedia(page);

		const samplePlay = {
			Filename: 'Test Artist - Test Song (Mapper) [Insane].osu',
			Mods: ['HD', 'DT'],
			MapScore: 2_345_678,
			MapCombo: 450,
			MapRank: 'S',
			MapMiss: 0,
			MapAccuracy: 0.9876,
			MapPP: 312.5,
			PlayedDate: '2026-01-15T12:00:00.000Z',
			Hash: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
			ScoreId: 501,
			MapGeki: 100,
			MapPerfect: 300,
			MapKatu: 10,
			MapGood: 5,
			MapBad: 0,
			SliderHeadHit: null,
			SliderTickHit: null,
			SliderRepeatHit: null,
			SliderEndHit: null
		};

		await page.route('**/api/users/42', (route) =>
			route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({
					Source: 'merged',
					UserId: 42,
					Username: 'TestDroidPlayer',
					Region: 'FR',
					BannerHash: null,
					OverallPP: 1234.5,
					OverallScore: 987_654_321,
					OverallAccuracy: 0.9876,
					OverallPlaycount: 250,
					GlobalRank: 15,
					CountryRank: 2,
					ScoreRank: 30,
					PPRank: 15,
					Registered: '2022-01-01T00:00:00.000Z',
					LastLogin: '2026-01-15T12:00:00.000Z',
					Top50Plays: [samplePlay],
					Last50Scores: [samplePlay]
				})
			})
		);

		await page.route('**/api/beatmaps', (route) =>
			route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify([])
			})
		);

		await page.route('**/api/users/42/badges*', (route) =>
			route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({
					badges: [
						{
							id: 'tournament-oddt-17-1st',
							title: 'osu!droid 17th Discord Tournament Champion',
							shortLabel: '1ST • ODDT 17',
							description: '1st place winner of ODDT 17',
							category: 'tournament',
							accentColor: '#f59e0b',
							icon: 'trophy',
							href: '/tournaments/oddt-17'
						}
					]
				})
			})
		);

		await page.route('**/api/users/42/tournaments*', (route) =>
			route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({
					tournaments: [
						{
							slug: 'oddt-17',
							name: 'osu!droid 17th Discord Tournament',
							shortName: 'ODDT 17',
							edition: 17,
							year: 2025,
							startDate: '2025-08-22',
							endDate: '2025-10-12',
							format: '1v1',
							kind: 'player',
							placement: '1st',
							placementRank: 1
						}
					]
				})
			})
		);

		await page.route('**/api/users/42/analytics', async (route) => {
			if (route.request().method() === 'POST') {
				await route.fulfill({
					status: 200,
					contentType: 'application/json',
					body: JSON.stringify({ ok: true })
				});
				return;
			}
			await route.fulfill({
				status: 404,
				contentType: 'application/json',
				body: JSON.stringify({ error: 'Not found' })
			});
		});

		await page.route('https://new.osudroid.moe/api2/frontend/score-search*', (route) =>
			route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify([
					{
						id: 501,
						uid: 42,
						username: 'TestDroidPlayer',
						filename: samplePlay.Filename,
						score: 2_345_678,
						combo: 450,
						mark: 'S',
						mode: 'osu',
						mods: [{ acronym: 'HD' }, { acronym: 'DT' }],
						accuracy: 0.9876,
						perfect: 300,
						geki: 100,
						good: 5,
						katu: 10,
						bad: 0,
						miss: 0,
						sliderHeadHit: 0,
						sliderTickHit: 0,
						sliderRepeatHit: 0,
						sliderEndHit: 0,
						date: 1768478400,
						hash: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
						pp: 312.5,
						ppMultiplier: 1
					}
				])
			})
		);

		await page.goto('/users/42');

		await expect(page).toHaveTitle(/TestDroidPlayer - osu!droid Profile/);
		await expect(
			page.getByRole('heading', { level: 1, name: 'TestDroidPlayer' }).first()
		).toBeVisible();

		const avatarImg = page.locator('img[alt="User Avatar"]:visible').first();
		await expect(avatarImg).toHaveAttribute('src', /\/api2\/frontend\/avatar\/userid\/42/);

		await expect(page.getByText('1ST • ODDT 17').first()).toBeVisible();
		await page.getByRole('tab', { name: 'Tournaments' }).click();
		await expect(page).toHaveURL(/tab=tournaments/);
		const historyEntry = page
			.locator('a:visible', { hasText: 'osu!droid 17th Discord Tournament' })
			.first();
		await expect(historyEntry).toBeVisible();
		await expect(historyEntry).toHaveAttribute(
			'href',
			/\/tournaments\/oddt-17#standings=TestDroidPlayer$/
		);

		await page.getByRole('tab', { name: 'Analytics' }).click();
		const quickScanButton = page.locator('button:visible', { hasText: 'Quick Scan' }).first();
		await quickScanButton.click();

		await expect(page.getByText('Quick scan complete').first()).toBeVisible();
	});

	test('beatmap leaderboard renders mocked beatmap metadata and switches sort order', async ({
		page
	}) => {
		await mockExternalMedia(page);

		const checksum = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

		await page.route('**/api/beatmapset/100', (route) =>
			route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({
					id: 100,
					title: 'Test Song',
					artist: 'Test Artist',
					creator: 'Test Mapper',
					status: 'ranked',
					covers: {},
					preview_url: '',
					beatmaps: [
						{
							id: 200,
							beatmapset_id: 100,
							version: 'Insane',
							mode: 'osu',
							difficulty_rating: 5.5,
							checksum,
							max_combo: 500,
							total_length: 120,
							bpm: 180,
							ar: 9,
							cs: 4,
							accuracy: 8,
							drain: 6
						}
					]
				})
			})
		);

		await page.route(`**/api/leaderboard/beatmaps/${checksum}*`, async (route) => {
			const url = new URL(route.request().url());
			const order = url.searchParams.get('order') ?? 'score';

			const scores = [
				{
					id: order === 'pp' ? 2 : 1,
					uid: order === 'pp' ? 88 : 44,
					username: order === 'pp' ? 'PpLeaderboardHero' : 'ScoreLeaderboardHero',
					filename: 'Test Artist - Test Song (Test Mapper) [Insane].osu',
					score: 1_500_000,
					combo: 500,
					mark: 'SS',
					mode: 'osu',
					mods: [{ acronym: 'HD' }],
					accuracy: 1,
					perfect: 400,
					geki: 120,
					good: 0,
					katu: 0,
					bad: 0,
					miss: 0,
					sliderHeadHit: 0,
					sliderTickHit: 0,
					sliderRepeatHit: 0,
					sliderEndHit: 0,
					date: 1768478400,
					hash: checksum,
					pp: 420,
					ppMultiplier: 1
				}
			];

			await route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify(scores)
			});
		});

		await page.goto('/leaderboard/beatmapsets/100/200');

		await expect(page.getByText('Test Song').first()).toBeVisible();
		await expect(page.locator('table tbody')).toContainText('ScoreLeaderboardHero');

		await expect(page.getByRole('columnheader', { name: 'Score' })).toHaveAttribute(
			'aria-sort',
			'descending'
		);
		await page.getByRole('button', { name: 'PP' }).click();

		await expect(page).toHaveURL(/order=pp/);
		await expect(page.locator('table tbody')).toContainText('PpLeaderboardHero');
	});

	test('every public page has complete link preview metadata', async ({ request }) => {
		const paths = ['/', '/leaderboard', '/tournaments', '/changelog', '/users/1'];
		for (const path of [...paths, '/leaderboard/beatmapsets/100/200']) {
			const html = await (await request.get(path)).text();
			expect(html.match(/<title>/g), path).toHaveLength(1);
			for (const tag of ['property="og:title"', 'property="og:image"', 'name="twitter:card"']) {
				expect(html, `${path} ${tag}`).toContain(`<meta ${tag}`);
			}
			expect(html, path).toMatch(
				new RegExp(`rel="canonical" href="https?://127.0.0.1:4173${path}"`)
			);
		}
		for (const path of paths.slice(0, 4)) {
			expect(await (await request.get(path)).text(), path).toContain('<meta name="description"');
		}
		expect((await request.get('/og-image.png')).status()).toBe(200);
	});

	test('changelog page lists the versions, folded on a phone', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/changelog');

		await expect(page.getByRole('heading', { level: 1, name: 'Changelog' }).first()).toBeVisible();
		// The current version comes first, already open, with nothing announced above it
		const current = page.getByRole('region').first();
		await expect(current).toHaveAccessibleName(/^\d+\.\d+\.\d+/);
		await expect(current.getByRole('listitem').first()).toBeVisible();

		const release = page.getByRole('region', { name: /^1\.4\.0/ });
		const change = release.getByRole('listitem').first();
		await expect(change).toBeHidden();
		await page
			.getByRole('navigation', { name: 'Versions' })
			.getByRole('link', { name: '1.4.0' })
			.click();
		await expect(change).toBeVisible();
		await expect(page).toHaveURL(/#v1\.4\.0$/);

		await page.setViewportSize({ width: 1280, height: 800 });
		await expect(
			page.getByRole('region', { name: /^1\.0\.0/ }).getByRole('heading', { name: 'Added' })
		).toBeVisible();
	});

	test('user not found page renders helpful fallback', async ({ page }) => {
		await page.goto('/users/not-found');

		await expect(page.getByRole('heading', { level: 1, name: 'Player not found' })).toBeVisible();
		await expect(page.getByRole('searchbox')).toHaveCount(1);
	});
});

// Served from e2e/fixtures/tournaments, so these pages are server-rendered with real data
test.describe('tournament smoke suite', () => {
	test.use({ baseURL: 'http://127.0.0.1:4174' });

	test('home shows the running event, its next match and the latest results', async ({ page }) => {
		await mockExternalMedia(page);
		await page.goto('/');
		await expect(page.getByRole('heading', { level: 2 })).toHaveText([
			'Ongoing tournament',
			'Next matches',
			'Top players',
			'Latest results'
		]);
		const featured = page.locator('main a[href="/tournaments/oddt-19"]').first();
		await expect(featured).toContainText('Advance Cup');
		const next = page.locator('main a', { hasText: 'EveOne' });
		await expect(next).toContainText('FayTwo');
		await expect(next).toHaveAttribute('href', /^\/tournaments\/oddt-19\?tab=matches/);
		await expect(page.locator('main a[href^="/tournaments/oddt-18"]')).toHaveCount(1);
	});

	test('tournaments archive, hall of fame, interactive bracket, match modal, mappools, and qualifiers render', async ({
		page
	}) => {
		await mockExternalMedia(page);

		await page.goto('/tournaments');
		await expect(page.getByRole('heading', { level: 1, name: 'Tournaments' })).toBeVisible();
		await page.getByRole('button', { name: 'All-Time Hall of Fame' }).click();
		await page.getByRole('button', { name: 'Podiums' }).click();
		await expect(
			page
				.getByRole('listitem')
				.filter({ hasText: /podium/ })
				.first()
		).toBeVisible();
		await page.getByRole('button', { name: 'Filters' }).click();
		await page.locator('#tournament-sort').selectOption('oldest');
		await expect(page.locator('article').first()).not.toContainText('Ongoing');
		await page.locator('#tournament-year').selectOption('2025');
		await expect(page.locator('article')).toHaveCount(1);
		await page.locator('#tournament-year').selectOption('all');
		await expect(page.getByText('osu!droid 17th Discord Tournament')).toBeVisible();

		await page.locator('#tournament-search').fill('Seasons');
		await expect(page.getByText('Map:')).toBeVisible();
		await expect(page.getByText('osu!droid 17th Discord Tournament')).toBeVisible();
		await page.locator('#tournament-search').fill('');

		await page.locator('article a[href="/tournaments/oddt-17"]').click();
		await expect(page).toHaveURL(/\/tournaments\/oddt-17$/);
		await expect(page.getByText('1st Place Champion')).toBeAttached();
		await expect(page.locator('table tbody').first()).toContainText('Asore');

		await page
			.getByRole('button', { name: 'Format, scoring and rules' })
			.filter({ visible: true })
			.click();
		await expect(page.getByText('Modified ScoreV2')).toBeVisible();

		await page.getByRole('link', { name: 'Matches', exact: true }).click();
		await expect(page.locator('button:visible', { hasText: '2 maps' }).first()).toBeVisible();
		await page.locator('button:visible', { hasText: 'GF-1' }).first().click();
		await expect(page.getByText('Map-by-Map Results')).toBeVisible();
		await expect(page.getByRole('dialog')).toContainText(
			'Camellia - Kizuitara Shunkashuutou [Seasons]'
		);
		await expect(page.getByText('Pick A')).toBeVisible();
		await expect(page.getByText('985,000')).toBeVisible();
		await page.getByRole('button', { name: 'Players' }).click();
		await expect(page.getByRole('dialog')).toContainText('MG_hypervisk');
		await expect(page.getByRole('link', { name: /Watch Stream VOD/ })).toBeVisible();
		await page.getByRole('button', { name: 'Close match details' }).click();

		await page.getByRole('link', { name: 'Maps', exact: true }).click();
		await expect(page.getByRole('link', { name: 'Download pack' })).toBeVisible();
		await expect(page.getByRole('link', { name: 'Kizuitara Shunkashuutou' })).toBeVisible();

		await page.getByRole('link', { name: 'Qualifiers', exact: true }).click();
		await expect(page.getByText('10,134,022').filter({ visible: true })).toBeVisible();
		await page.getByRole('link', { name: /Team \(1\)/ }).click();
		await expect(page.getByText('Team Alpha').filter({ visible: true })).toBeVisible();

		await page.getByRole('link', { name: 'Staff', exact: true }).click();
		await expect(page.getByRole('link', { name: 'SiXiG' })).toBeVisible();

		await page.goto('/tournaments/oddt-17#staff=SiXiG');
		await expect(page.locator('[data-highlight="true"]', { hasText: 'SiXiG' })).toBeVisible();
	});

	test('tournaments archive and detail views have no horizontal overflow on mobile (390x844)', async ({
		page
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await mockExternalMedia(page);

		const assertNoPageOverflow = async () => {
			const hasOverflow = await page.evaluate(
				() => document.documentElement.scrollWidth > document.documentElement.clientWidth
			);
			expect(hasOverflow).toBe(false);
		};

		await page.goto('/tournaments');
		await expect(page.getByRole('heading', { level: 1, name: 'Tournaments' })).toBeVisible();
		await assertNoPageOverflow();

		await page.locator('article a[href="/tournaments/oddt-18"]').click();
		await expect(page).toHaveURL(/\/tournaments\/oddt-18$/);
		await expect(page.getByText('1st Place Champion')).toBeAttached();
		await assertNoPageOverflow();

		await page.getByRole('link', { name: 'Matches', exact: true }).click();
		await assertNoPageOverflow();
		await page.locator('button', { hasText: 'GF-1' }).first().click();
		await expect(page.getByText('Map-by-Map Results')).toBeVisible();
		await page.getByRole('button', { name: 'Players' }).click();
		await expect(page.getByRole('dialog')).toContainText('AugustoDroid');
		await page.getByRole('button', { name: 'Close match details' }).click();

		await page.getByRole('link', { name: 'Maps', exact: true }).click();
		await assertNoPageOverflow();

		await page.getByRole('link', { name: 'Qualifiers', exact: true }).click();
		await expect(page.getByRole('link', { name: /Team \(1\)/ })).toBeVisible();
		await assertNoPageOverflow();
	});

	test('unknown tournaments and pages answer 404 with a single, descriptive title', async ({
		page,
		request
	}) => {
		for (const path of ['/tournaments/nope', '/nope']) {
			const response = await request.get(path);
			expect(response.status()).toBe(404);
			expect((await response.text()).match(/<title>/g)).toHaveLength(1);
		}
		await page.goto('/tournaments/nope');
		await expect(page).toHaveTitle('Page Not Found - osu!droid Hub');
		await expect(page.getByText('Tournament not found')).toBeVisible();
	});
});
