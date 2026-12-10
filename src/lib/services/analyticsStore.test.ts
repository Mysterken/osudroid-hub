import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
	closeAnalyticsDb,
	configureAnalyticsDbPath,
	getSharedPlayerAnalytics,
	pruneFirstPlaceCandidates,
	saveSharedPlayerAnalytics,
	upsertBeatmapLeaders,
	type SharedAnalyticsRecord
} from './analyticsStore.ts';

function makeSampleRecord(uid: number): SharedAnalyticsRecord {
	return {
		uid,
		mode: 'deep',
		stats: {
			playCount: 15,
			maxCombo: 500,
			maxComboPlay: null,
			highestScore: null,
			grades: { XH: 0, SH: 1, X: 2, S: 5, A: 4, B: 2, C: 1, D: 0 },
			hits: { perfect: 1000, geki: 200, good: 50, katu: 10, bad: 5, miss: 3 },
			mods: {},
			timeline: { '2026-01': 15 },
			ppTimeline: [{ date: 1767225600, cumulativePp: 1200 }],
			mappers: { Mapper: 10 },
			artists: { Artist: 10 },
			firstPlaces: [],
			duplicateHashes: 2
		},
		lastScoreId: 9001,
		pagesFetched: 1,
		hashesTotal: 10,
		hashesChecked: 10,
		checkedHashes: ['a'.repeat(32)],
		rawPpPlays: [{ hash: 'a'.repeat(32), date: 1767225600, pp: 300 }],
		bestScores: { ['a'.repeat(32)]: { score: 900_000, pp: 300, mark: 'S', id: 9001 } },
		lastUpdated: 1767225700
	};
}

describe('SQLite analyticsStore', () => {
	let tempDir: string;
	let dbFile: string;

	beforeEach(() => {
		tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'osudroid-analytics-db-'));
		dbFile = path.join(tempDir, 'analytics.db');
		configureAnalyticsDbPath(dbFile);
	});

	afterEach(() => {
		closeAnalyticsDb();
		configureAnalyticsDbPath(path.resolve('data/analytics.db'));
		fs.rmSync(tempDir, { recursive: true, force: true });
	});

	it('saves and retrieves shared player analytics records', () => {
		expect(getSharedPlayerAnalytics(42)).toBeNull();

		const record = makeSampleRecord(42);
		saveSharedPlayerAnalytics(record);

		const loaded = getSharedPlayerAnalytics(42);
		expect(loaded).toEqual(record);

		// Preserves monotonic lastScoreId even if an older payload arrives
		saveSharedPlayerAnalytics({ ...record, lastScoreId: 100, lastUpdated: 1767225800 });
		expect(getSharedPlayerAnalytics(42)?.lastScoreId).toBe(9001);
	});

	it('upserts beatmap leaders and prunes #1 candidates accurately', () => {
		const now = Math.floor(Date.now() / 1000);
		const confirmedHash = 'a'.repeat(32);
		const skippedHash = 'b'.repeat(32);
		const staleHash = 'c'.repeat(32);
		const unknownHash = 'd'.repeat(32);
		const tieVerifyHash = 'e'.repeat(32);

		const count = upsertBeatmapLeaders([
			{
				hash: confirmedHash,
				topUid: 42,
				topUsername: 'Ken',
				topScore: 950_000,
				topPp: 320,
				topScoreId: 100,
				checkedAt: now
			},
			{
				hash: skippedHash,
				topUid: null,
				topUsername: 'Rival',
				topScore: 1_200_000,
				topPp: 400,
				topScoreId: 101,
				checkedAt: now
			},
			{
				hash: staleHash,
				topUid: 99,
				topUsername: 'OldLeader',
				topScore: 2_000_000,
				topPp: 500,
				topScoreId: 102,
				checkedAt: now - 48 * 3600
			},
			{
				hash: tieVerifyHash,
				topUid: 99,
				topUsername: 'Other',
				topScore: 800_000,
				topPp: 250,
				topScoreId: 103,
				checkedAt: now
			}
		]);
		expect(count).toBe(4);

		const result = pruneFirstPlaceCandidates(42, [
			{ hash: confirmedHash, bestScore: 950_000 },
			{ hash: skippedHash, bestScore: 900_000 },
			{ hash: staleHash, bestScore: 900_000 },
			{ hash: unknownHash, bestScore: 900_000 },
			{ hash: tieVerifyHash, bestScore: 800_000 }
		]);

		expect(result.confirmed).toEqual([confirmedHash]);
		expect(result.skipped).toEqual([skippedHash]);
		expect(result.toVerify).toEqual([staleHash, unknownHash, tieVerifyHash]);
	});

	it('preserves deep mode during incremental quick sync and rejects stale overwrites', () => {
		const deepRecord = makeSampleRecord(77);
		saveSharedPlayerAnalytics(deepRecord);

		// Quick incremental sync with equal/higher hashesChecked keeps mode = 'deep'
		saveSharedPlayerAnalytics({
			...deepRecord,
			mode: 'quick',
			lastScoreId: 9100,
			hashesChecked: 10,
			lastUpdated: 1767225900
		});
		const afterQuickSync = getSharedPlayerAnalytics(77);
		expect(afterQuickSync?.mode).toBe('deep');
		expect(afterQuickSync?.lastScoreId).toBe(9100);

		// Completely stale write (both lastScoreId and hashesChecked lower) is ignored
		saveSharedPlayerAnalytics({
			...deepRecord,
			mode: 'quick',
			lastScoreId: 5000,
			hashesChecked: 2,
			lastUpdated: 1767226000
		});
		const afterStaleWrite = getSharedPlayerAnalytics(77);
		expect(afterStaleWrite?.lastScoreId).toBe(9100);
		expect(afterStaleWrite?.hashesChecked).toBe(10);
	});
});
