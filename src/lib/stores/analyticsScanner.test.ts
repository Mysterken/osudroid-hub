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
		expect(scanner.stats.ppTimeline.at(-1)?.cumulativePp).toBeCloseTo(
			400 + 300 * 0.95 + 416.6667 * (1 - Math.pow(0.9994, 2)),
			2
		);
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
});
