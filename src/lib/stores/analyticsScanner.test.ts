import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BeatmapScore } from '#lib/models/beatmapScore.ts';
import type { Play } from '#lib/models/play.ts';
import { PlayerAnalyticsScanner } from './analyticsScanner.svelte.ts';

function makeScore(overrides: Partial<BeatmapScore>): BeatmapScore {
	return {
		id: 1,
		uid: 42,
		username: 'Ken',
		filename: 'Artist - Title (Mapper) [Diff].osu',
		score: 100_000,
		combo: 300,
		mark: 'S',
		mode: 'osu',
		mods: [],
		accuracy: 0.99,
		perfect: 200,
		geki: 50,
		good: 10,
		katu: 5,
		bad: 0,
		miss: 0,
		sliderHeadHit: 0,
		sliderTickHit: 0,
		sliderRepeatHit: 0,
		sliderEndHit: 0,
		date: 1_760_000_000,
		hash: 'a'.repeat(32),
		pp: 300,
		ppMultiplier: 1,
		...overrides
	};
}

describe('PlayerAnalyticsScanner', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('performs incremental delta sync stopping at lastScoreId and avoids double-counting top50Plays', async () => {
		const hashA = 'a'.repeat(32);
		const hashB = 'b'.repeat(32);
		const sharedSnapshot = {
			mode: 'quick',
			stats: {
				playCount: 1,
				maxCombo: 300,
				maxComboPlay: null,
				highestScore: null,
				grades: { XH: 0, SH: 0, X: 0, S: 1, A: 0, B: 0, C: 0, D: 0 },
				hits: { perfect: 200, geki: 50, good: 10, katu: 5, bad: 0, miss: 0 },
				mods: {},
				timeline: { '2025-10': 1 },
				ppTimeline: [],
				mappers: {},
				artists: {},
				firstPlaces: [],
				duplicateHashes: 0
			},
			lastScoreId: 10,
			pagesFetched: 1,
			hashesTotal: 1,
			hashesChecked: 0,
			checkedHashes: [],
			rawPpPlays: [{ hash: hashA, date: 1_760_000_000, pp: 300 }],
			bestScores: { [hashA]: { score: 100_000, pp: 300, mark: 'S', id: 10 } },
			lastUpdated: 1_760_000_000
		};

		const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
			const url = String(input);
			if (url === '/api/users/42/analytics') {
				return new Response(JSON.stringify(sharedSnapshot), { status: 200 });
			}
			if (url.includes('score-search?uid=42&order=date&page=0')) {
				return new Response(
					JSON.stringify([
						makeScore({ id: 12, hash: hashB, score: 250_000, pp: 400, date: 1_762_000_000 }),
						makeScore({ id: 10, hash: hashA, score: 100_000, pp: 300 })
					]),
					{ status: 200 }
				);
			}
			return new Response(JSON.stringify({ ok: true }), { status: 200 });
		});
		vi.stubGlobal('fetch', fetchMock);

		const scanner = new PlayerAnalyticsScanner(42);
		const top50: Play[] = [
			{
				Filename: 'Artist - Title (Mapper) [Diff]',
				Mods: ['NM'],
				MapScore: 250_000,
				MapCombo: 300,
				MapRank: 'S',
				MapMiss: 0,
				MapAccuracy: 0.99,
				MapPP: 400,
				PlayedDate: new Date(1_762_000_000 * 1000).toISOString(),
				Hash: hashB
			}
		];

		await scanner.start(false, 'quick', top50);

		expect(scanner.stats.playCount).toBe(2);
		expect(scanner.lastScoreId).toBe(12);
		// Must call order=date instead of order=sid when resuming
		expect(fetchMock.mock.calls.some(([u]) => String(u).includes('order=date&page=0'))).toBe(true);
		expect(fetchMock.mock.calls.some(([u]) => String(u).includes('order=sid'))).toBe(false);
		// Final timeline entry must not double-count top50Play already seen in delta
		expect(scanner.stats.ppTimeline.at(-1)?.cumulativePp).toBeCloseTo(400 + 300 * 0.95, 2);
	});

	it('prunes known higher #1s and verifies remaining maps via /api2/game/leaderboard/', async () => {
		const skippedHash = 'a'.repeat(32);
		const firstHash = 'b'.repeat(32);

		const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
			const url = String(input);
			if (url === '/api/users/42/analytics') {
				return new Response(JSON.stringify({ error: 'not found' }), { status: 404 });
			}
			if (url.includes('score-search?uid=42&order=sid&page=0')) {
				return new Response(
					JSON.stringify([
						makeScore({ id: 20, hash: skippedHash, score: 500_000, pp: 200 }),
						makeScore({ id: 21, hash: firstHash, score: 900_000, pp: 450 })
					]),
					{ status: 200 }
				);
			}
			if (url === '/api/analytics/prune-firsts') {
				return new Response(
					JSON.stringify({ confirmed: [], skipped: [skippedHash], toVerify: [firstHash] }),
					{ status: 200 }
				);
			}
			if (url.includes('/api2/game/leaderboard/')) {
				return new Response(
					JSON.stringify({
						MapHash: firstHash,
						Type: 'score',
						Top50Plays: [
							{
								Rank: 1,
								ScoreId: 21,
								Username: 'Ken',
								Mods: [],
								MapTotalScore: 900_000,
								MapCombo: 300,
								MapRank: 'S',
								MapAccuracy: 99,
								MapPP: 450
							}
						]
					}),
					{ status: 200 }
				);
			}
			return new Response(JSON.stringify({ ok: true }), { status: 200 });
		});
		vi.stubGlobal('fetch', fetchMock);

		const scanner = new PlayerAnalyticsScanner(42);
		await scanner.start(false, 'deep');

		expect(scanner.prunedCount).toBe(1);
		expect(scanner.hashesChecked).toBe(2);
		expect(scanner.stats.firstPlaces).toHaveLength(1);
		expect(scanner.stats.firstPlaces[0].Hash).toBe(firstHash);
		// Skipped hash was never queried against /api2/game/leaderboard/
		expect(
			fetchMock.mock.calls.filter(([u]) => String(u).includes('/api2/game/leaderboard/'))
		).toHaveLength(1);
		expect(fetchMock.mock.calls.some(([u]) => String(u) === '/api/analytics/leaders')).toBe(true);
	});

	it('allows running a deep scan after a quick scan without wiping scraped history', async () => {
		const firstHash = 'aaaa1111aaaa1111aaaa1111aaaa1111';
		const secondHash = 'bbbb2222bbbb2222bbbb2222bbbb2222';

		const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
			const url = typeof input === 'string' ? input : input.toString();
			if (url.endsWith('/api/users/99/analytics')) {
				return new Response(JSON.stringify({ error: 'not found' }), { status: 404 });
			}
			if (url.includes('/score-search') && url.includes('order=sid')) {
				return new Response(
					JSON.stringify([
						{
							id: 500,
							hash: firstHash,
							filename: 'Artist - Song [Diff].osu',
							score: 1_000_000,
							pp: 500,
							mark: 'S',
							combo: 300,
							accuracy: 99,
							perfect: 200,
							geki: 100,
							good: 2,
							katu: 1,
							bad: 0,
							miss: 0,
							mods: [],
							date: 1_700_000_000
						},
						{
							id: 499,
							hash: secondHash,
							filename: 'Artist - Song 2 [Diff].osu',
							score: 500_000,
							pp: 250,
							mark: 'A',
							combo: 150,
							accuracy: 95,
							perfect: 150,
							geki: 50,
							good: 10,
							katu: 5,
							bad: 1,
							miss: 2,
							mods: [],
							date: 1_700_000_000
						}
					]),
					{ status: 200 }
				);
			}
			if (
				url.includes('/score-search') &&
				(url.includes('order=pp') || url.includes('order=date'))
			) {
				return new Response(JSON.stringify([]), { status: 200 });
			}
			if (url === '/api/analytics/prune-firsts') {
				return new Response(
					JSON.stringify({
						confirmed: [],
						skipped: [secondHash],
						toVerify: [firstHash]
					}),
					{ status: 200 }
				);
			}
			if (url.includes('/api2/game/leaderboard/')) {
				return new Response(
					JSON.stringify({
						Top50Plays: [
							{
								ScoreId: 500,
								Username: 'Player99',
								MapTotalScore: 1_000_000,
								MapCombo: 300,
								MapRank: 'S',
								MapAccuracy: 99,
								MapPP: 500
							}
						]
					}),
					{ status: 200 }
				);
			}
			return new Response(JSON.stringify({ ok: true }), { status: 200 });
		});
		vi.stubGlobal('fetch', fetchMock);

		const scanner = new PlayerAnalyticsScanner(99);
		await scanner.start(false, 'quick');
		expect(scanner.status).toBe('done');
		expect(scanner.mode).toBe('quick');
		expect(scanner.stats.playCount).toBe(2);
		expect(scanner.stats.firstPlaces).toHaveLength(0);

		await scanner.start(false, 'deep');
		expect(scanner.status).toBe('done');
		expect(scanner.mode).toBe('deep');
		expect(scanner.hashesChecked).toBe(2);
		expect(scanner.stats.firstPlaces).toHaveLength(1);
		expect(scanner.stats.firstPlaces[0].Hash).toBe(firstHash);
	});

	it('evicts sniped #1s on subsequent deep scans and chunks prune-firsts payloads over 5,000', async () => {
		const snipedViaPrune = '1'.repeat(32);
		const snipedViaLeaderboard = '2'.repeat(32);
		const keptFirst = '3'.repeat(32);

		const existingStats = {
			playCount: 3,
			maxCombo: 500,
			maxComboPlay: null,
			highestScore: null,
			grades: { XH: 0, SH: 0, X: 0, S: 3, A: 0, B: 0, C: 0, D: 0 },
			hits: { perfect: 300, geki: 100, good: 0, katu: 0, bad: 0, miss: 0 },
			mods: {},
			timeline: {},
			ppTimeline: [],
			mappers: {},
			artists: {},
			duplicateHashes: 0,
			firstPlaces: [
				{ Hash: snipedViaPrune, Filename: 'A', MapScore: 1000, MapPP: 200, ScoreId: 1 },
				{ Hash: snipedViaLeaderboard, Filename: 'B', MapScore: 1000, MapPP: 200, ScoreId: 2 },
				{ Hash: keptFirst, Filename: 'C', MapScore: 1000, MapPP: 200, ScoreId: 3 }
			]
		};

		const pruneChunkSizes: number[] = [];

		const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
			const url = typeof input === 'string' ? input : input.toString();
			if (url.endsWith('/api/users/77/analytics')) {
				if (init?.method === 'POST') {
					return new Response(JSON.stringify({ ok: true }), { status: 200 });
				}
				return new Response(
					JSON.stringify({
						mode: 'deep',
						stats: existingStats,
						lastScoreId: 500,
						pagesFetched: 1,
						hashesTotal: 3,
						hashesChecked: 3,
						checkedHashes: [snipedViaPrune, snipedViaLeaderboard, keptFirst],
						rawPpPlays: [],
						bestScores: {
							[snipedViaPrune]: { score: 1000, pp: 200, mark: 'S', id: 1 },
							[snipedViaLeaderboard]: { score: 1000, pp: 200, mark: 'S', id: 2 },
							[keptFirst]: { score: 1000, pp: 200, mark: 'S', id: 3 }
						},
						lastUpdated: 1_700_000_000
					}),
					{ status: 200 }
				);
			}
			if (url.includes('/score-search')) {
				return new Response(JSON.stringify([]), { status: 200 });
			}
			if (url === '/api/analytics/prune-firsts') {
				const body = JSON.parse(String(init?.body ?? '{}')) as {
					candidates: { hash: string; bestScore: number }[];
				};
				pruneChunkSizes.push(body.candidates.length);
				if (body.candidates.length <= 3) {
					return new Response(
						JSON.stringify({
							confirmed: [keptFirst],
							skipped: [snipedViaPrune],
							toVerify: [snipedViaLeaderboard]
						}),
						{ status: 200 }
					);
				}
				return new Response(
					JSON.stringify({
						confirmed: [],
						skipped: body.candidates.map((c) => c.hash),
						toVerify: []
					}),
					{ status: 200 }
				);
			}
			if (url.includes('/api2/game/leaderboard/')) {
				return new Response(
					JSON.stringify({
						Top50Plays: [
							{
								ScoreId: 9999,
								Username: 'Sniper',
								MapTotalScore: 1500,
								MapCombo: 400,
								MapRank: 'S',
								MapAccuracy: 99.5,
								MapPP: 300
							}
						]
					}),
					{ status: 200 }
				);
			}
			return new Response(JSON.stringify({ ok: true }), { status: 200 });
		});
		vi.stubGlobal('fetch', fetchMock);

		const scanner = new PlayerAnalyticsScanner(77);
		await scanner.start(false, 'deep');

		expect(pruneChunkSizes[0]).toBe(3);
		expect(scanner.stats.firstPlaces.map((fp) => fp.Hash)).toEqual([keptFirst]);

		// Verify chunking when > 5,000 candidates are passed to pruneCandidates
		pruneChunkSizes.length = 0;
		const bulkCandidates = Array.from({ length: 5_200 }, (_, i) => ({
			hash: i.toString(16).padStart(32, '0'),
			bestScore: 100
		}));
		const bulkResult = await (
			scanner as unknown as {
				pruneCandidates: (
					c: { hash: string; bestScore: number }[],
					s: AbortSignal
				) => Promise<{ confirmed: string[]; skipped: string[]; toVerify: string[] }>;
			}
		).pruneCandidates(bulkCandidates, new AbortController().signal);
		expect(pruneChunkSizes).toEqual([5000, 200]);
		expect(bulkResult.skipped).toHaveLength(5200);
	});

	it('filters candidates with rankedOnly and constructs #1s from summary metadata without extra requests', async () => {
		const rankedSHash = 'aaaa0000aaaa0000aaaa0000aaaa0000';
		const unrankedSHash = 'cccc0000cccc0000cccc0000cccc0000';

		const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
			const url = typeof input === 'string' ? input : input.toString();
			if (url.endsWith('/api/users/88/analytics')) {
				if (init?.method === 'POST') {
					return new Response(JSON.stringify({ ok: true }), { status: 200 });
				}
				return new Response(
					JSON.stringify({
						mode: 'quick',
						stats: {
							playCount: 3,
							maxCombo: 400,
							maxComboPlay: null,
							highestScore: null,
							grades: { XH: 0, SH: 0, X: 0, S: 2, A: 1, B: 0, C: 0, D: 0 },
							hits: { perfect: 300, geki: 100, good: 0, katu: 0, bad: 0, miss: 0 },
							mods: {},
							timeline: {},
							ppTimeline: [],
							mappers: {},
							artists: {},
							duplicateHashes: 0,
							firstPlaces: []
						},
						lastScoreId: 800,
						pagesFetched: 1,
						hashesTotal: 3,
						hashesChecked: 0,
						checkedHashes: [],
						rawPpPlays: [],
						bestScores: {
							[rankedSHash]: {
								score: 1_500_000,
								pp: 350,
								mark: 'S',
								id: 801,
								filename: 'Artist - Ranked S [Diff].osu',
								date: 1_700_000_000,
								accuracy: 0.992,
								combo: 400,
								mods: 'HD'
							},
							[unrankedSHash]: {
								score: 1_100_000,
								pp: 0,
								mark: 'S',
								id: 803,
								filename: 'Artist - Unranked S [Diff].osu'
							}
						},
						lastUpdated: 1_700_000_000
					}),
					{ status: 200 }
				);
			}
			if (url.includes('/score-search')) {
				return new Response(JSON.stringify([]), { status: 200 });
			}
			if (url === '/api/analytics/prune-firsts') {
				const body = JSON.parse(String(init?.body ?? '{}')) as {
					candidates: { hash: string }[];
				};
				return new Response(
					JSON.stringify({
						confirmed: [],
						skipped: [],
						toVerify: body.candidates.map((c) => c.hash)
					}),
					{ status: 200 }
				);
			}
			if (url.includes('/api2/game/leaderboard/')) {
				return new Response(
					JSON.stringify({
						Top50Plays: [
							{
								ScoreId: 801,
								Username: 'Player88',
								MapTotalScore: 1_500_000,
								MapCombo: 400,
								MapRank: 'S',
								MapAccuracy: 0.992,
								MapPP: 350
							}
						]
					}),
					{ status: 200 }
				);
			}
			return new Response(JSON.stringify({ ok: true }), { status: 200 });
		});
		vi.stubGlobal('fetch', fetchMock);

		const scanner = new PlayerAnalyticsScanner(88);
		await scanner.start(false, 'deep', [], { rankedOnly: true });

		// Only the ranked map was verified
		expect(scanner.hashesChecked).toBe(1);
		expect(scanner.stats.firstPlaces).toHaveLength(1);
		expect(scanner.stats.firstPlaces[0].Hash).toBe(rankedSHash);
		expect(scanner.stats.firstPlaces[0].Filename).toBe('Artist - Ranked S [Diff].osu');
		expect(scanner.stats.firstPlaces[0].Mods).toEqual(['HD']);

		// No extra order=score score-search request was made because metadata came from bestScores
		expect(fetchMock.mock.calls.some(([u]) => String(u).includes('order=score'))).toBe(false);

		// A follow-up unfiltered deep scan picks up the remaining unchecked unranked map
		await scanner.start(false, 'deep', [], { rankedOnly: false });
		expect(scanner.hashesChecked).toBe(2);
	});

	it('delta sync picks up an improved score that kept its old id', async () => {
		// osu!droid keeps one row per map: a new best keeps its id and gets a new date
		const [hashA, hashB] = ['a'.repeat(32), 'b'.repeat(32)];
		const snapshot = {
			mode: 'quick',
			stats: {
				playCount: 2,
				maxCombo: 300,
				maxComboPlay: null,
				highestScore: null,
				grades: { XH: 0, SH: 0, X: 0, S: 0, A: 2, B: 0, C: 0, D: 0 },
				hits: { perfect: 400, geki: 100, good: 20, katu: 10, bad: 0, miss: 0 },
				mods: {},
				timeline: { '2025-10': 2 },
				ppTimeline: [],
				mappers: {},
				artists: {},
				firstPlaces: [],
				duplicateHashes: 0
			},
			lastScoreId: 10,
			pagesFetched: 1,
			hashesTotal: 2,
			hashesChecked: 0,
			checkedHashes: [],
			rawPpPlays: [],
			bestScores: {
				[hashA]: { score: 100_000, pp: 300, mark: 'A', id: 5, date: 1_760_000_000, mods: 'HD' },
				[hashB]: { score: 100_000, pp: 200, mark: 'A', id: 10, date: 1_760_000_100 }
			},
			lastUpdated: 1_760_000_100
		};
		let saved: { bestScores: Record<string, { score: number; mods?: string }> } | undefined;

		vi.stubGlobal(
			'fetch',
			vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
				const url = String(input);
				if (url === '/api/users/42/analytics') {
					if (init?.method === 'POST') saved = JSON.parse(String(init.body));
					else return new Response(JSON.stringify(snapshot), { status: 200 });
				}
				if (url.includes('order=date&page=0')) {
					const noMods = null as unknown as BeatmapScore['mods'];
					return new Response(
						JSON.stringify([
							makeScore({
								id: 5,
								hash: hashA,
								score: 180_000,
								mark: 'S',
								mods: noMods,
								date: 1_762_000_000
							}),
							makeScore({ id: 12, hash: 'c'.repeat(32), mark: 'S', date: 1_761_000_000 }),
							makeScore({ id: 10, hash: hashB, mark: 'A', date: 1_760_000_100 })
						]),
						{ status: 200 }
					);
				}
				return new Response(JSON.stringify([]), { status: 200 });
			})
		);

		const scanner = new PlayerAnalyticsScanner(42);
		await scanner.start(false, 'quick');

		// Only the new map is one more play; the improved one moves from A to S
		expect(scanner.stats.playCount).toBe(3);
		expect(scanner.stats.grades).toMatchObject({ A: 1, S: 2 });
		expect(scanner.stats.hits.perfect).toBe(600);
		expect(saved?.bestScores[hashA].score).toBe(180_000);
		// The old score's mods say nothing about the new one
		expect(saved?.bestScores[hashA].mods).toBeUndefined();
	});

	it('takes the mods of a #1 from the game leaderboard when score-search has none', async () => {
		const hash = 'd'.repeat(32);
		vi.stubGlobal(
			'fetch',
			vi.fn(async (input: RequestInfo | URL) => {
				const url = String(input);
				if (url === '/api/users/42/analytics') return new Response('{}', { status: 404 });
				if (url.includes('order=sid&page=0')) {
					const mods = null as unknown as BeatmapScore['mods'];
					return new Response(JSON.stringify([makeScore({ id: 30, hash, mods })]), {
						status: 200
					});
				}
				if (url === '/api/analytics/prune-firsts') {
					return new Response(JSON.stringify({ confirmed: [], skipped: [], toVerify: [hash] }));
				}
				if (url.includes('/api2/game/leaderboard/')) {
					return new Response(
						JSON.stringify({
							Top50Plays: [{ ScoreId: 30, Mods: [{ acronym: 'HD' }], MapTotalScore: 100_000 }]
						})
					);
				}
				return new Response(JSON.stringify([]));
			})
		);

		const scanner = new PlayerAnalyticsScanner(42);
		await scanner.start(false, 'deep');

		expect(scanner.stats.firstPlaces[0].Mods).toEqual([{ acronym: 'HD' }]);
	});

	it('keeps one mod bucket per set, also for saved scans, and never counts a row twice', async () => {
		const hash = 'e'.repeat(32);
		const bucket = { count: 1, ppCount: 1, totalPp: 300, avgPp: 300 };
		const bestRow = { score: 100_000, pp: 300, mark: 'S', id: 30, date: 1, mods: 'HRHD' };
		const snapshot = {
			mode: 'quick',
			stats: {
				playCount: 2,
				grades: { S: 2 },
				mods: { HRHD: bucket, HDRV6HR: bucket },
				timeline: {},
				ppTimeline: [],
				mappers: {},
				artists: {},
				firstPlaces: []
			},
			lastScoreId: 30,
			bestScores: { [hash]: bestRow }
		};
		const mods = [{ acronym: 'DT' }, { acronym: 'RV6' }, { acronym: 'HD' }];
		vi.stubGlobal(
			'fetch',
			vi.fn(async (input: RequestInfo | URL) => {
				const url = String(input);
				if (url === '/api/users/42/analytics') return new Response(JSON.stringify(snapshot));
				if (url.includes('order=date&page=0')) {
					const improved = makeScore({ id: 30, hash, mods, score: 200_000, pp: 500 });
					return new Response(JSON.stringify([improved]));
				}
				return new Response(JSON.stringify([]));
			})
		);

		const scanner = new PlayerAnalyticsScanner(42);
		await scanner.loadSavedState();
		expect(scanner.stats.mods).toEqual({
			HDHR: { count: 2, ppCount: 2, totalPp: 600, avgPp: 300 }
		});

		await scanner.start(false, 'quick');

		expect(scanner.stats.playCount).toBe(2);
		expect(scanner.stats.mods).toEqual({
			HDHR: bucket,
			HDDT: { count: 1, ppCount: 1, totalPp: 500, avgPp: 500 }
		});
	});
});
