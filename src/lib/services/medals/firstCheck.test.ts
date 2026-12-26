import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	closeAnalyticsDb,
	configureAnalyticsDbPath,
	saveSharedPlayerAnalytics,
	upsertBeatmapLeaders,
	type SharedAnalyticsRecord
} from '#lib/services/analyticsStore.ts';
import { clearCache } from '#lib/services/cache.ts';
import { resetUpstreamBudget } from '#lib/utils/upstreamBudget.ts';
import { REQUEST_EVERY_MS, resetCheckQueue } from './checkQueue.ts';
import { configureMedalsPath } from './definitions.ts';
import { queueFirstCheck, READS_PER_PLAYER_PER_DAY } from './firstCheck.ts';
import { closeMedalsDb, configureMedalsDbPath, getStoredMedals } from './store.ts';

const hash = (n: number) => n.toString(16).padStart(32, '0');
const PLAYED = Date.parse('2022-01-01T00:00:00Z') / 1000;

describe('first place checks', () => {
	let dir: string;
	/** The leader of each map. */
	let leaders: Record<string, number>;
	let read: string[];
	let down: boolean;

	const medal = (id: string, rule: object) => ({
		id,
		category: 'c',
		name: { en: id, fr: id },
		description: { en: 'd', fr: 'd' },
		rule
	});
	const rank = [{ metric: 'mapRank', op: '<=', value: 1 }];

	const write = (medals: unknown[]) => {
		const file = path.join(dir, 'medals.json');
		const categories = [{ id: 'c', name: { en: 'Cat', fr: 'Cat' } }];
		fs.writeFileSync(file, JSON.stringify({ categories, medals }));
		configureMedalsPath(file);
	};

	/** A shared scan claiming a first place on each map, the earlier ones played first. */
	const share = (uid: number, maps: number[]) =>
		saveSharedPlayerAnalytics({
			uid,
			mode: 'quick',
			stats: {
				firstPlaces: maps.map((n) => ({
					Hash: hash(n),
					PlayedDate: new Date((PLAYED + n * 60) * 1000).toISOString()
				}))
			},
			lastScoreId: 1,
			pagesFetched: 1,
			hashesTotal: maps.length,
			hashesChecked: maps.length,
			checkedHashes: maps.map(hash),
			rawPpPlays: [],
			bestScores: {},
			lastUpdated: PLAYED
		} as unknown as SharedAnalyticsRecord);

	const run = () => vi.advanceTimersByTimeAsync(REQUEST_EVERY_MS * 20);
	const earned = (uid: number) => getStoredMedals(uid).map((m) => [m.medalId, m.achievedAt]);

	beforeEach(() => {
		dir = fs.mkdtempSync(path.join(os.tmpdir(), 'firsts-'));
		configureMedalsDbPath(path.join(dir, 'medals.db'));
		configureAnalyticsDbPath(path.join(dir, 'analytics.db'));
		write([medal('top', { type: 'score', all: rank })]);
		leaders = {};
		read = [];
		down = false;
		clearCache();
		resetUpstreamBudget();
		resetCheckQueue();
		vi.useFakeTimers({ now: Date.parse('2030-01-01T00:00:00Z') });
		vi.stubGlobal(
			'fetch',
			vi.fn(async (input: string | URL) => {
				const map = new URL(input).searchParams.get('hash')!;
				read.push(map);
				if (down) return new Response('', { status: 500 });
				const n = Number.parseInt(map, 16);
				const uid = leaders[map] ?? 999;
				return Response.json([
					{ id: n + 1, uid, hash: map, date: PLAYED + n * 60, score: 1, mods: [] }
				]);
			})
		);
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		closeMedalsDb();
		closeAnalyticsDb();
		fs.rmSync(dir, { recursive: true, force: true });
	});

	it('confirms the oldest claim that holds and stops there', async () => {
		share(1, [3, 1, 2, 4]);
		leaders = { [hash(2)]: 1, [hash(3)]: 1 };
		expect(queueFirstCheck(1, 'a')).toBe(true);
		await run();
		expect(read).toEqual([hash(1), hash(2)]);
		expect(earned(1)).toEqual([['top', PLAYED + 120]]);
		expect(queueFirstCheck(1, 'a')).toBe(false);
	});

	it('gives nothing for a forged claim, and reads a few maps a day, each once', async () => {
		share(
			2,
			Array.from({ length: 40 }, (_, i) => i + 1)
		);
		queueFirstCheck(2, 'a');
		await run();
		expect(read).toHaveLength(READS_PER_PLAYER_PER_DAY);
		expect(earned(2)).toEqual([]);

		await vi.advanceTimersByTimeAsync(3_600_000);
		expect(queueFirstCheck(2, 'a')).toBe(false);

		await vi.advanceTimersByTimeAsync(86_400_000);
		queueFirstCheck(2, 'a');
		await run();
		expect(new Set(read).size).toBe(READS_PER_PLAYER_PER_DAY * 2);
	});

	it('reads as many maps as a medal asking for several needs', async () => {
		write([medal('pair', { type: 'collect', count: 2, all: rank })]);
		share(3, [1, 2, 3, 4]);
		leaders = Object.fromEntries([1, 2, 3, 4].map((n) => [hash(n), 3]));
		queueFirstCheck(3, 'a');
		await run();
		expect(read).toEqual([hash(1), hash(2)]);
		expect(earned(3)).toEqual([['pair', PLAYED + 120]]);
	});

	it('also looks where the leader reports point', async () => {
		upsertBeatmapLeaders([
			{
				hash: hash(7),
				topUid: 4,
				topUsername: 'x',
				topScore: 1,
				topPp: null,
				topScoreId: 8,
				checkedAt: PLAYED
			}
		]);
		leaders = { [hash(7)]: 4 };
		queueFirstCheck(4, 'a');
		await run();
		expect(earned(4)).toHaveLength(1);
	});

	it('does nothing without a claim or without such a medal', () => {
		expect(queueFirstCheck(5, 'a')).toBe(false);
		write([medal('combo', { type: 'score', all: [{ metric: 'combo', op: '>=', value: 1 }] })]);
		share(5, [1]);
		expect(queueFirstCheck(5, 'a')).toBe(false);
	});

	it('gives up on an upstream that is down', async () => {
		share(6, [1, 2, 3, 4, 5, 6, 7, 8]);
		down = true;
		queueFirstCheck(6, 'a');
		await vi.advanceTimersByTimeAsync(3_600_000);
		expect(read.length).toBeLessThanOrEqual(READS_PER_PLAYER_PER_DAY * 3);
		expect(new Set(read).size).toBeLessThanOrEqual(READS_PER_PLAYER_PER_DAY);
		expect(earned(6)).toEqual([]);
	});
});
