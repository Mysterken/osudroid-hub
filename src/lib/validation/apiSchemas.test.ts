import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import {
	batchBeatmapsBodySchema,
	beatmapHashSchema,
	beatmapIdOrHashSchema,
	beatmapScoresQuerySchema,
	beatmapsetIdSchema,
	leaderboardQuerySchema,
	uidSchema,
	usernameSchema
} from './apiSchemas.ts';

describe('API validation schemas', () => {
	it('validates uidSchema and rejects traversal or non-digits', () => {
		expect(v.safeParse(uidSchema, ' 12345 ').output).toBe('12345');
		expect(v.safeParse(uidSchema, '../etc').success).toBe(false);
		expect(v.safeParse(uidSchema, '123abc').success).toBe(false);
	});

	it('validates usernameSchema and blocks path separators', () => {
		expect(v.safeParse(usernameSchema, ' Mysterken ').output).toBe('Mysterken');
		expect(v.safeParse(usernameSchema, '').success).toBe(false);
		expect(v.safeParse(usernameSchema, 'foo/bar').success).toBe(false);
		expect(v.safeParse(usernameSchema, 'a'.repeat(65)).success).toBe(false);
	});

	it('validates and normalizes leaderboardQuerySchema', () => {
		expect(v.parse(leaderboardQuerySchema, {})).toEqual({
			type: 'pp',
			country: 'all',
			page: 1,
			limit: 50
		});

		expect(
			v.parse(leaderboardQuerySchema, { type: 'score', country: 'fr', page: '3', limit: '25' })
		).toEqual({
			type: 'score',
			country: 'FR',
			page: 3,
			limit: 25
		});

		expect(v.safeParse(leaderboardQuerySchema, { type: 'invalid' }).success).toBe(false);
		expect(v.safeParse(leaderboardQuerySchema, { country: '../FR' }).success).toBe(false);
		expect(v.safeParse(leaderboardQuerySchema, { page: '0' }).success).toBe(false);
		expect(v.safeParse(leaderboardQuerySchema, { limit: '101' }).success).toBe(false);
	});

	it('normalizes MD5 beatmap hashes and validates score queries', () => {
		const upper = 'A'.repeat(32);
		expect(v.parse(beatmapHashSchema, upper)).toBe('a'.repeat(32));
		expect(v.safeParse(beatmapHashSchema, 'not-a-hash').success).toBe(false);

		expect(v.parse(beatmapScoresQuerySchema, {})).toEqual({ order: 'score', page: 0 });
		expect(v.safeParse(beatmapScoresQuerySchema, { order: 'hack' }).success).toBe(false);
	});

	it('validates beatmap IDs, hashes, and strict integer beatmapset IDs', () => {
		expect(v.parse(beatmapIdOrHashSchema, '123456')).toBe('123456');
		expect(v.parse(beatmapIdOrHashSchema, 'F'.repeat(32))).toBe('f'.repeat(32));
		expect(v.safeParse(beatmapIdOrHashSchema, '123abc').success).toBe(false);

		expect(v.parse(beatmapsetIdSchema, '0')).toBe(0);
		expect(v.parse(beatmapsetIdSchema, '420')).toBe(420);
		expect(v.safeParse(beatmapsetIdSchema, '123abc').success).toBe(false);
		expect(v.safeParse(beatmapsetIdSchema, '-5').success).toBe(false);
	});

	it('validates batch beatmap lookups and enforces max length of 100', () => {
		expect(
			v.parse(batchBeatmapsBodySchema, {
				lookups: [{ filename: 'Artist - Title [Diff]', hash: null }]
			})
		).toEqual({
			lookups: [{ filename: 'Artist - Title [Diff]', hash: undefined }]
		});

		expect(v.safeParse(batchBeatmapsBodySchema, { lookups: [{ filename: '' }] }).success).toBe(
			false
		);

		const tooMany = Array.from({ length: 101 }, (_, i) => ({ filename: `Map ${i}` }));
		expect(v.safeParse(batchBeatmapsBodySchema, { lookups: tooMany }).success).toBe(false);
	});
});

describe('leaderboard page size', () => {
	it('accepts at most 50, the most osu!droid will return', () => {
		expect(v.safeParse(leaderboardQuerySchema, { limit: '50' }).success).toBe(true);
		expect(v.safeParse(leaderboardQuerySchema, { limit: '51' }).success).toBe(false);
	});
});
