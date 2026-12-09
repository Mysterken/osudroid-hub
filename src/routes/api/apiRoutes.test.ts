import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotFoundError as OsuNotFoundError } from '#lib/services/errors/osuApiError.ts';
import { NotFoundError as UserNotFoundError } from '#lib/services/errors/userErrors.ts';

const userServiceMock = vi.hoisted(() => ({
	getUserProfile: vi.fn(),
	searchUserByUsername: vi.fn()
}));
const leaderboardServiceMock = vi.hoisted(() => ({
	getLeaderboard: vi.fn()
}));
const osudroidApiMock = vi.hoisted(() => ({
	fetchBeatmapScoresFromApi: vi.fn()
}));
const fetchBeatmapsMock = vi.hoisted(() => ({
	batchFetchBeatmaps: vi.fn()
}));
const osuApiMock = vi.hoisted(() => ({
	getBeatmaps: vi.fn(),
	lookupBeatmap: vi.fn(),
	getBeatmapset: vi.fn()
}));

vi.mock('#lib/services/userService.ts', () => userServiceMock);
vi.mock('#lib/services/leaderboardService.ts', () => leaderboardServiceMock);
vi.mock('#lib/services/osudroidApi.ts', () => osudroidApiMock);
vi.mock('#lib/services/beatmaps/fetchBeatmaps.ts', () => fetchBeatmapsMock);
vi.mock('#lib/services/osuApi.ts', () => osuApiMock);

import { GET as getHealth } from './health/+server.ts';
import { GET as getUser } from './users/[id]/+server.ts';
import { GET as searchUser } from './users/search/[username]/+server.ts';
import { GET as getLeaderboard } from './leaderboard/+server.ts';
import { GET as getBeatmapScores } from './leaderboard/beatmaps/[hash]/+server.ts';
import { POST as postBeatmapsBatch } from './beatmaps/+server.ts';
import { GET as getBeatmapById } from './beatmaps/[id]/+server.ts';
import { GET as getBeatmapsetById } from './beatmapset/[beatmapsetId]/+server.ts';

describe('API routes', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('GET /api/health returns 200 ok', async () => {
		const res = await getHealth({} as Parameters<typeof getHealth>[0]);
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ status: 'ok' });
	});

	it('GET /api/users/[id] validates numeric UID and returns profile or 404', async () => {
		const bad = await getUser({ params: { id: 'abc' } } as Parameters<typeof getUser>[0]);
		expect(bad.status).toBe(400);

		userServiceMock.getUserProfile.mockResolvedValueOnce({ UserId: 42, Username: 'Ken' });
		const ok = await getUser({ params: { id: '42' } } as Parameters<typeof getUser>[0]);
		expect(ok.status).toBe(200);
		expect(await ok.json()).toEqual({ UserId: 42, Username: 'Ken' });

		userServiceMock.getUserProfile.mockRejectedValueOnce(new UserNotFoundError('missing'));
		const missing = await getUser({ params: { id: '99' } } as Parameters<typeof getUser>[0]);
		expect(missing.status).toBe(404);
	});

	it('GET /api/users/search/[username] rejects invalid usernames and proxies valid searches', async () => {
		const bad = await searchUser({
			params: { username: 'bad/name' }
		} as Parameters<typeof searchUser>[0]);
		expect(bad.status).toBe(400);

		userServiceMock.searchUserByUsername.mockResolvedValueOnce({ UserId: 7, Username: 'Myster' });
		const ok = await searchUser({
			params: { username: 'Myster' }
		} as Parameters<typeof searchUser>[0]);
		expect(ok.status).toBe(200);
		expect(userServiceMock.searchUserByUsername).toHaveBeenCalledWith('Myster');
	});

	it('GET /api/leaderboard validates query parameters and passes defaults', async () => {
		const bad = await getLeaderboard({
			url: new URL('http://localhost/api/leaderboard?limit=500')
		} as Parameters<typeof getLeaderboard>[0]);
		expect(bad.status).toBe(400);

		leaderboardServiceMock.getLeaderboard.mockResolvedValueOnce({
			players: [],
			totalPages: 1,
			currentPage: 1
		});
		const ok = await getLeaderboard({
			url: new URL('http://localhost/api/leaderboard?country=fr')
		} as Parameters<typeof getLeaderboard>[0]);
		expect(ok.status).toBe(200);
		expect(leaderboardServiceMock.getLeaderboard).toHaveBeenCalledWith('pp', 'FR', 1, 50);
	});

	it('GET /api/leaderboard/beatmaps/[hash] validates hash & query and returns [] on 404', async () => {
		const bad = await getBeatmapScores({
			params: { hash: 'short' },
			url: new URL('http://localhost/api/leaderboard/beatmaps/short')
		} as Parameters<typeof getBeatmapScores>[0]);
		expect(bad.status).toBe(400);

		const hash = 'A'.repeat(32);
		osudroidApiMock.fetchBeatmapScoresFromApi.mockRejectedValueOnce(new UserNotFoundError('none'));
		const empty = await getBeatmapScores({
			params: { hash },
			url: new URL(`http://localhost/api/leaderboard/beatmaps/${hash}?order=pp&page=1`)
		} as Parameters<typeof getBeatmapScores>[0]);
		expect(empty.status).toBe(200);
		expect(await empty.json()).toEqual([]);
		expect(osudroidApiMock.fetchBeatmapScoresFromApi).toHaveBeenCalledWith('a'.repeat(32), 'pp', 1);
	});

	it('POST /api/beatmaps validates JSON body and bounds lookups', async () => {
		const badJson = await postBeatmapsBatch({
			request: new Request('http://localhost/api/beatmaps', { method: 'POST', body: '{bad' })
		} as Parameters<typeof postBeatmapsBatch>[0]);
		expect(badJson.status).toBe(400);

		const emptyRes = await postBeatmapsBatch({
			request: new Request('http://localhost/api/beatmaps', {
				method: 'POST',
				body: JSON.stringify({ lookups: [] })
			})
		} as Parameters<typeof postBeatmapsBatch>[0]);
		expect(emptyRes.status).toBe(200);
		expect(await emptyRes.json()).toEqual([]);
		expect(fetchBeatmapsMock.batchFetchBeatmaps).not.toHaveBeenCalled();

		fetchBeatmapsMock.batchFetchBeatmaps.mockResolvedValueOnce([{ key: 'k', beatmap: null }]);
		const ok = await postBeatmapsBatch({
			request: new Request('http://localhost/api/beatmaps', {
				method: 'POST',
				body: JSON.stringify({ lookups: [{ filename: 'Artist - Song' }] })
			})
		} as Parameters<typeof postBeatmapsBatch>[0]);
		expect(ok.status).toBe(200);
		expect(fetchBeatmapsMock.batchFetchBeatmaps).toHaveBeenCalledTimes(1);
	});

	it('GET /api/beatmaps/[id] returns fallback for unranked hash and validates ID', async () => {
		const bad = await getBeatmapById({
			params: { id: 'invalid!' }
		} as Parameters<typeof getBeatmapById>[0]);
		expect(bad.status).toBe(400);

		const hash = 'b'.repeat(32);
		osuApiMock.lookupBeatmap.mockRejectedValueOnce(new OsuNotFoundError('unranked'));
		const fallback = await getBeatmapById({
			params: { id: hash }
		} as Parameters<typeof getBeatmapById>[0]);
		expect(fallback.status).toBe(200);
		expect(await fallback.json()).toMatchObject({ id: hash, beatmapset_id: 0 });
	});

	it('GET /api/beatmapset/[beatmapsetId] rejects partial numbers and handles fallback ID 0', async () => {
		const bad = await getBeatmapsetById({
			params: { beatmapsetId: '123abc' }
		} as Parameters<typeof getBeatmapsetById>[0]);
		expect(bad.status).toBe(400);

		const zero = await getBeatmapsetById({
			params: { beatmapsetId: '0' }
		} as Parameters<typeof getBeatmapsetById>[0]);
		expect(zero.status).toBe(200);
		expect(await zero.json()).toMatchObject({ id: 0, title: 'Unknown Title' });
	});
});
