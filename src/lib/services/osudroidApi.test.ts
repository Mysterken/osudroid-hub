import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as HttpClientModule from '#lib/utils/httpClient.ts';
import { HttpError } from '#lib/utils/httpClient.ts';
import { clearCache } from '#lib/services/cache.ts';
import { ApiError, NotFoundError } from '#lib/services/errors/userErrors.ts';

const httpMock = vi.hoisted(() => ({
	httpGetJson: vi.fn()
}));

vi.mock('#lib/utils/httpClient.ts', async (importOriginal) => {
	const actual = await importOriginal<typeof HttpClientModule>();
	return {
		...actual,
		...httpMock
	};
});

import {
	fetchBeatmapLeaderboardFromGameApi,
	fetchBeatmapScoresFromApi,
	fetchLeaderboardFromApi,
	fetchUserFromApi,
	fetchUserFromApiByUsername,
	fetchUserTopScoresFromApi
} from './osudroidApi.ts';

const sampleApiPlayer = {
	UserId: 12345,
	Username: 'Myster/Test',
	OverallScore: 1000,
	OverallPP: 500,
	OverallPlaycount: 50,
	OverallAccuracy: 0.985,
	Region: 'FR',
	GlobalRank: 10,
	CountryRank: 2,
	Registered: '2024-01-01',
	LastLogin: '2025-01-01',
	Supporter: false,
	CoreDeveloper: false,
	Developer: false,
	Contributor: false,
	Top50Plays: [],
	Last50Scores: [],
	Source: 'api' as const
};

describe('osudroidApi service', () => {
	beforeEach(() => {
		clearCache();
		httpMock.httpGetJson.mockReset();
	});

	afterEach(() => {
		clearCache();
	});

	it('encodes UID and caches fetchUserFromApi responses', async () => {
		httpMock.httpGetJson.mockResolvedValueOnce(sampleApiPlayer);

		const player1 = await fetchUserFromApi('12345');
		const player2 = await fetchUserFromApi('12345');

		expect(player1.UserId).toBe(12345);
		expect(player2.Source).toBe('api');
		expect(httpMock.httpGetJson).toHaveBeenCalledTimes(1);
		expect(httpMock.httpGetJson).toHaveBeenCalledWith(
			'https://new.osudroid.moe/api2/frontend/profile-uid/12345'
		);
	});

	it('encodes username and caches fetchUserFromApiByUsername case-insensitively', async () => {
		httpMock.httpGetJson.mockResolvedValueOnce(sampleApiPlayer);

		await fetchUserFromApiByUsername('Myster/Test');
		await fetchUserFromApiByUsername('myster/test');

		expect(httpMock.httpGetJson).toHaveBeenCalledTimes(1);
		expect(httpMock.httpGetJson).toHaveBeenCalledWith(
			'https://new.osudroid.moe/api2/frontend/profile-username/Myster%2FTest'
		);
	});

	it('maps 404 to NotFoundError and other HTTP errors to ApiError', async () => {
		httpMock.httpGetJson.mockRejectedValueOnce(new HttpError(404, 'Not Found', 'https://api/404'));
		await expect(fetchUserFromApi('999')).rejects.toBeInstanceOf(NotFoundError);

		httpMock.httpGetJson.mockRejectedValueOnce(
			new HttpError(503, 'Unavailable', 'https://api/503')
		);
		await expect(fetchLeaderboardFromApi('pp', 'FR', 1, 50)).rejects.toBeInstanceOf(ApiError);
	});

	it('passes query params when fetching beatmap scores', async () => {
		const hash = 'a'.repeat(32);
		httpMock.httpGetJson.mockResolvedValueOnce([{ id: 1, score: 100000 }]);

		const scores = await fetchBeatmapScoresFromApi(hash, 'pp', 2);
		expect(scores).toEqual([{ id: 1, score: 100000 }]);
		expect(httpMock.httpGetJson).toHaveBeenCalledWith(
			'https://new.osudroid.moe/api2/frontend/score-search',
			{ params: { hash, order: 'pp', page: 2 } }
		);
	});

	it('fetches deduplicated top 50 leaderboard from /api2/game/leaderboard/', async () => {
		const hash = 'b'.repeat(32);
		httpMock.httpGetJson.mockResolvedValueOnce({
			MapHash: hash,
			Type: 'score',
			Top50Plays: [{ Rank: 1, ScoreId: 500, Username: 'Winner', MapTotalScore: 999999 }]
		});

		const res = await fetchBeatmapLeaderboardFromGameApi(hash, 'score', 42);
		expect(res.Top50Plays).toHaveLength(1);
		expect(httpMock.httpGetJson).toHaveBeenCalledWith(
			'https://new.osudroid.moe/api2/game/leaderboard/',
			{ params: { hash, type: 'score', uid: 42 } }
		);
	});

	it('enriches null mods on page 0 from /api2/game/leaderboard/', async () => {
		const hash = 'c'.repeat(32);
		httpMock.httpGetJson
			.mockResolvedValueOnce([
				{ id: 101, score: 1000000, mods: null },
				{ id: 102, score: 900000, mods: [{ acronym: 'EZ' }] }
			])
			.mockResolvedValueOnce({
				MapHash: hash,
				Type: 'score',
				Top50Plays: [
					{
						Rank: 1,
						ScoreId: 101,
						Username: 'Player1',
						Mods: [{ acronym: 'HD' }, { acronym: 'HR' }]
					}
				]
			});

		const scores = await fetchBeatmapScoresFromApi(hash, 'score', 0);
		expect(scores).toEqual([
			{ id: 101, score: 1000000, mods: [{ acronym: 'HD' }, { acronym: 'HR' }] },
			{ id: 102, score: 900000, mods: [{ acronym: 'EZ' }] }
		]);
		expect(httpMock.httpGetJson).toHaveBeenCalledWith(
			'https://new.osudroid.moe/api2/game/leaderboard/',
			{ params: { hash, type: 'score', uid: undefined } }
		);
	});

	it('falls back gracefully when game leaderboard mod enrichment fails', async () => {
		const hash = 'd'.repeat(32);
		httpMock.httpGetJson
			.mockResolvedValueOnce([{ id: 201, score: 500000, mods: null }])
			.mockRejectedValueOnce(new HttpError(503, 'Unavailable', 'https://api/503'));

		const scores = await fetchBeatmapScoresFromApi(hash, 'pp', 0);
		expect(scores).toEqual([{ id: 201, score: 500000, mods: null }]);
	});

	it('fetches user top scores sorted by pp from /score-search', async () => {
		httpMock.httpGetJson.mockResolvedValueOnce([{ id: 301, hash: 'e'.repeat(32), pp: 450 }]);

		const scores = await fetchUserTopScoresFromApi('33306', 0);
		expect(scores).toEqual([{ id: 301, hash: 'e'.repeat(32), pp: 450 }]);
		expect(httpMock.httpGetJson).toHaveBeenCalledWith(
			'https://new.osudroid.moe/api2/frontend/score-search',
			{ params: { uid: '33306', order: 'pp', page: 0 } }
		);
	});
});
