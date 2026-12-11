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

		const leaderboardLink = page.getByRole('link', { name: 'Global Leaderboard' });
		await expect(leaderboardLink).toBeVisible();
		await expect(leaderboardLink).toHaveAttribute('href', '/leaderboard');

		await expect(page.getByRole('contentinfo')).toBeVisible();
	});

	test('global leaderboard renders mocked players and updates filters via URL', async ({
		page
	}) => {
		await page.route('**/api/leaderboard?*', async (route) => {
			const url = new URL(route.request().url());
			const type = url.searchParams.get('type') ?? 'pp';
			const country = url.searchParams.get('country') ?? 'all';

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
				body: JSON.stringify({ players, totalPages: 3 })
			});
		});

		await page.goto('/leaderboard');

		await expect(page.getByRole('heading', { level: 1, name: 'Leaderboard' })).toBeVisible();
		await expect(page.locator('table tbody')).toContainText('MockTopPlayer');

		await page.locator('#ranking-type').selectOption('score');
		await page.locator('#country-filter').selectOption('FR');

		await expect(page).toHaveURL(/type=score/);
		await expect(page).toHaveURL(/country=FR/);
		await expect(page.locator('table tbody')).toContainText('FrenchScoreAce');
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
		const historyToggle = page.locator('button:visible', { hasText: 'Tournament History' }).first();
		await expect(historyToggle).toBeVisible();
		await historyToggle.click();
		const historyEntry = page
			.locator('a:visible', { hasText: 'osu!droid 17th Discord Tournament' })
			.first();
		await expect(historyEntry).toBeVisible();
		await expect(historyEntry).toHaveAttribute(
			'href',
			/\/tournaments\/oddt-17#standings=TestDroidPlayer$/
		);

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

		await page.locator('#score-order').selectOption('pp');

		await expect(page).toHaveURL(/order=pp/);
		await expect(page.locator('table tbody')).toContainText('PpLeaderboardHero');
	});

	test('changelog page renders MDsveX markdown content', async ({ page }) => {
		await page.goto('/changelog');

		await expect(page.getByRole('heading', { level: 1, name: 'Changelog' }).first()).toBeVisible();
		await expect(page.locator('article.changelog-prose')).toBeVisible();
	});

	test('user not found page renders helpful fallback', async ({ page }) => {
		await page.goto('/users/not-found');

		await expect(page.getByRole('heading', { level: 2, name: 'User Not Found' })).toBeVisible();
		await expect(page.getByRole('link', { name: 'Back to Home' })).toHaveAttribute('href', '/');
	});

	test('tournaments archive, hall of fame, interactive bracket, match modal, mappools, and qualifiers render', async ({
		page
	}) => {
		await mockExternalMedia(page);

		const mockTournament = {
			slug: 'oddt-17',
			name: 'osu!droid 17th Discord Tournament',
			shortName: 'ODDT 17',
			edition: 17,
			year: 2025,
			startDate: '2025-08-22',
			endDate: '2025-10-12',
			format: '1v1',
			status: 'completed',
			tiebreakerSetId: 2314646,
			bannerUrl: 'https://assets.ppy.sh/beatmaps/2314646/covers/cover@2x.jpg',
			rules: {
				format: 'Head-to-Head (1v1)',
				scoring: 'Modified ScoreV2',
				elimination: 'Double Elimination from RO16',
				winCondition: 'BO15 Grand Finals'
			},
			links: {
				sheet: 'https://docs.google.com/spreadsheets/d/example',
				bracket: 'https://challonge.com/example'
			},
			standings: [
				{
					placement: '1st',
					placementRank: 1,
					seed: 'Top Seed',
					country: 'Russia',
					countryCode: 'RU',
					players: [
						{ uid: 406407, username: 'Asore', country: 'Russia', countryCode: 'RU', rank: 4 }
					]
				},
				{
					placement: '2nd',
					placementRank: 2,
					seed: 'Top Seed',
					country: 'Brazil',
					countryCode: 'BR',
					players: [
						{ uid: 177086, username: 'MG_hypervisk', country: 'Brazil', countryCode: 'BR', rank: 7 }
					]
				}
			],
			staff: [
				{
					role: 'Referee',
					grantsBadge: true,
					players: [{ uid: 43, username: 'SiXiG', countryCode: 'ID' }]
				}
			],
			matches: [
				{
					id: 'GF-1',
					round: 'Grand Finals',
					bracket: 'grand_finals',
					roomId: '150',
					date: '12/10/2025 14:00',
					teamA: 'Asore',
					teamB: 'MG_hypervisk',
					uidA: 406407,
					uidB: 177086,
					countryA: 'RU',
					countryB: 'BR',
					scoreA: 8,
					scoreB: 5,
					referee: 'SiXiG',
					streamer: 'NeroYuki',
					commentator: 'Dynoblade',
					bansA: ['DT1'],
					bansB: ['HR2'],
					picksA: ['NM1'],
					picksB: ['HR1'],
					maps: [
						{
							slot: 'NM1',
							pickedBy: 'A',
							scoreA: 985000,
							scoreB: 920000,
							winner: 'A',
							playerScoresA: [{ username: 'Asore', uid: 406407, score: 985000 }],
							playerScoresB: [{ username: 'MG_hypervisk', uid: 177086, score: 920000 }]
						},
						{ slot: 'HR1', pickedBy: 'B', scoreA: 870000, scoreB: 940000, winner: 'B' }
					],
					vodUrl: 'https://youtube.com/watch?v=dQw4w9WgXcQ'
				}
			],
			mappools: [
				{
					round: 'Grand Finals',
					packUrl: 'https://www.mediafire.com/file/pack.zip/file',
					maps: [
						{
							slot: 'NM1',
							title: 'Camellia - Kizuitara Shunkashuutou [Seasons]',
							description: 'Jump',
							beatmapsetId: 100,
							beatmapId: 200,
							sr: 9.47,
							droidSr: 6.96,
							mapper: 'Leaf',
							coverUrl: 'https://assets.ppy.sh/beatmaps/100/covers/cover.jpg'
						}
					]
				}
			],
			qualifiers: [
				{
					rank: 1,
					group: 'RO32',
					uid: 406407,
					username: 'Asore',
					countryCode: 'RU',
					totalScore: 10134022,
					mapScores: { NM1: { rank: 1, score: 1000000 } }
				}
			],
			teamQualifiers: [
				{
					rank: 1,
					username: 'Team Alpha',
					countryCode: 'RU',
					totalScore: 20500000,
					mapScores: { NM1: { rank: 1, score: 1950000 } }
				}
			]
		};

		await page.route('**/api/tournaments', (route) =>
			route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({
					tournaments: [
						{
							slug: mockTournament.slug,
							name: mockTournament.name,
							shortName: mockTournament.shortName,
							edition: mockTournament.edition,
							year: mockTournament.year,
							startDate: mockTournament.startDate,
							endDate: mockTournament.endDate,
							format: mockTournament.format,
							status: mockTournament.status,
							bannerUrl: mockTournament.bannerUrl,
							links: mockTournament.links,
							participantCount: 2,
							mappoolCount: 1,
							matchCount: 1,
							staffCount: 1,
							hasQualifiers: true,
							hasBracket: true,
							podium: mockTournament.standings,
							searchIndex: {
								players: ['Asore', 'MG_hypervisk'],
								teams: [],
								staff: ['SiXiG'],
								maps: ['Camellia - Kizuitara Shunkashuutou [Seasons] (Sotarks)']
							}
						}
					],
					hallOfFame: [
						{
							uid: 406407,
							username: 'Asore',
							countryCode: 'RU',
							titles: 2,
							podiums: 3,
							appearances: 5,
							bestPlacement: '1st',
							bestPlacementRank: 1,
							tournaments: [{ slug: 'oddt-17', shortName: 'ODDT 17', year: 2025, placement: '1st' }]
						}
					],
					years: [2025],
					formats: ['1v1']
				})
			})
		);

		await page.route('**/api/tournaments/oddt-17', (route) =>
			route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify(mockTournament)
			})
		);

		await page.goto('/tournaments');
		await expect(
			page.getByRole('heading', { level: 1, name: 'Tournaments Archive' })
		).toBeVisible();
		await expect(page.getByText('All-Time Hall of Fame')).toBeVisible();
		await expect(page.locator('#tournament-sort')).toBeVisible();
		await page.getByRole('button', { name: 'Podiums' }).click();
		await expect(page.getByText('osu!droid 17th Discord Tournament')).toBeVisible();

		await page.locator('#tournament-search').fill('Seasons');
		await expect(page.getByText('Map:')).toBeVisible();
		await expect(page.getByText('osu!droid 17th Discord Tournament')).toBeVisible();
		await page.locator('#tournament-search').fill('');

		await page.getByRole('link', { name: 'View Details' }).click();
		await expect(page).toHaveURL(/\/tournaments\/oddt-17$/);
		await expect(page.getByText('1st Place Champion')).toBeVisible();
		await expect(page.locator('table tbody')).toContainText('Asore');
		await page.getByRole('button', { name: 'Player', exact: true }).click();

		await page.getByRole('button', { name: /Format, Scoring & Rules/ }).click();
		await expect(page.getByText('Modified ScoreV2')).toBeVisible();

		await page.getByRole('button', { name: /Bracket & Matches \(1\)/ }).click();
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

		await page.getByRole('button', { name: /Mappools \(1\)/ }).click();
		await expect(page.getByRole('link', { name: /Download Mappool Pack/ })).toBeVisible();
		await expect(
			page.getByRole('link', { name: 'Camellia - Kizuitara Shunkashuutou [Seasons]' })
		).toBeVisible();

		await page.getByRole('button', { name: /Qualifiers \(1\)/ }).click();
		await expect(page.getByText('10,134,022')).toBeVisible();
		await page.getByRole('button', { name: /Team \(1\)/ }).click();
		await expect(page.getByText('Team Alpha')).toBeVisible();

		await page.getByRole('button', { name: /Staff \(1\)/ }).click();
		await expect(page.getByRole('link', { name: 'SiXiG' })).toBeVisible();

		await page.goto('/tournaments/oddt-17#staff=SiXiG');
		await expect(page.locator('[data-highlight="true"]', { hasText: 'SiXiG' })).toBeVisible();
	});

	test('tournaments archive and detail views have no horizontal overflow on mobile (390x844)', async ({
		page
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await mockExternalMedia(page);

		const mobileTournament = {
			slug: 'oddt-18',
			name: 'osu!droid 18th Discord Tournament',
			shortName: 'ODDT 18',
			edition: 18,
			year: 2026,
			startDate: '2026-05-15',
			endDate: '2026-06-28',
			format: '2v2',
			status: 'completed',
			standings: [
				{
					placement: '1st',
					placementRank: 1,
					teamName: 'Pão de queijo is my waifu 2',
					countryCode: 'BR',
					players: [
						{ uid: 1001, username: 'WilsonPaiDeSanto', countryCode: 'BR' },
						{ uid: 1002, username: 'MG_Hypervisk', countryCode: 'BR' }
					]
				}
			],
			matches: [
				{
					id: 'GF-1',
					round: 'Grand Finals',
					bracket: 'grand_finals',
					teamA: 'Pão de queijo is my waifu 2',
					teamB: 'Never Give Up',
					playersA: [
						{ uid: 1001, username: 'WilsonPaiDeSanto' },
						{ uid: 1002, username: 'MG_Hypervisk' }
					],
					playersB: [
						{ uid: 1003, username: 'AugustoDroid' },
						{ uid: 1004, username: 'akbar22' }
					],
					scoreA: 8,
					scoreB: 7,
					maps: [
						{
							slot: 'TB',
							pickedBy: 'TB',
							scoreA: 1500000,
							scoreB: 1450000,
							winner: 'A',
							playerScoresA: [
								{ username: 'WilsonPaiDeSanto', score: 780000 },
								{ username: 'MG_Hypervisk', score: 720000 }
							],
							playerScoresB: [
								{ username: 'AugustoDroid', score: 730000 },
								{ username: 'akbar22', score: 720000 }
							]
						}
					]
				}
			],
			mappools: [
				{
					round: 'Grand Finals',
					maps: [
						{
							slot: 'TB',
							title: 'Example Long Tournament Tiebreaker Title [Extra]',
							beatmapsetId: 100,
							beatmapId: 200,
							sr: 7.5
						}
					]
				}
			],
			qualifiers: [
				{
					rank: 1,
					username: 'WilsonPaiDeSanto',
					countryCode: 'BR',
					totalScore: 9500000,
					mapScores: { NM1: { rank: 1, score: 950000 } }
				}
			],
			teamQualifiers: [
				{
					rank: 1,
					username: 'Pão de queijo is my waifu 2',
					countryCode: 'BR',
					totalScore: 18500000,
					mapScores: { NM1: { rank: 1, score: 1850000 } }
				}
			]
		};

		await page.route('**/api/tournaments', (route) =>
			route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({
					tournaments: [
						{
							slug: mobileTournament.slug,
							name: mobileTournament.name,
							shortName: mobileTournament.shortName,
							edition: mobileTournament.edition,
							year: mobileTournament.year,
							startDate: mobileTournament.startDate,
							endDate: mobileTournament.endDate,
							format: mobileTournament.format,
							status: mobileTournament.status,
							links: {},
							participantCount: 1,
							mappoolCount: 1,
							matchCount: 1,
							staffCount: 0,
							hasQualifiers: true,
							hasBracket: true,
							podium: mobileTournament.standings
						}
					],
					hallOfFame: [],
					years: [2026],
					formats: ['2v2']
				})
			})
		);

		await page.route('**/api/tournaments/oddt-18', (route) =>
			route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify(mobileTournament)
			})
		);

		const assertNoPageOverflow = async () => {
			const hasOverflow = await page.evaluate(
				() => document.documentElement.scrollWidth > document.documentElement.clientWidth
			);
			expect(hasOverflow).toBe(false);
		};

		await page.goto('/tournaments');
		await expect(
			page.getByRole('heading', { level: 1, name: 'Tournaments Archive' })
		).toBeVisible();
		await assertNoPageOverflow();

		await page.getByRole('link', { name: 'View Details' }).click();
		await expect(page).toHaveURL(/\/tournaments\/oddt-18$/);
		await expect(page.getByText('1st Place Champion')).toBeVisible();
		await assertNoPageOverflow();

		await page.getByRole('button', { name: /Bracket & Matches \(1\)/ }).click();
		await assertNoPageOverflow();
		await page.locator('button', { hasText: 'GF-1' }).first().click();
		await expect(page.getByText('Map-by-Map Results')).toBeVisible();
		await page.getByRole('button', { name: 'Players' }).click();
		await expect(page.getByRole('dialog')).toContainText('AugustoDroid');
		await page.getByRole('button', { name: 'Close match details' }).click();

		await page.getByRole('button', { name: /Mappools \(1\)/ }).click();
		await assertNoPageOverflow();

		await page.getByRole('button', { name: /Qualifiers \(1\)/ }).click();
		await expect(page.getByRole('button', { name: /Team \(1\)/ })).toBeVisible();
		await assertNoPageOverflow();
	});
});
