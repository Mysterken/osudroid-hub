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
	fetchBeatmapScoresFromApi: vi.fn(),
	fetchUserTopScoresFromApi: vi.fn()
}));
const fetchBeatmapsMock = vi.hoisted(() => ({
	batchFetchBeatmaps: vi.fn()
}));
const osuApiMock = vi.hoisted(() => ({
	getBeatmaps: vi.fn(),
	lookupBeatmap: vi.fn(),
	getBeatmapset: vi.fn()
}));
const analyticsStoreMock = vi.hoisted(() => ({
	getSharedAnalyticsSize: vi.fn(),
	getSharedAnalyticsJson: vi.fn(),
	getSharedPlayerAnalytics: vi.fn(),
	saveSharedPlayerAnalytics: vi.fn(),
	pruneFirstPlaceCandidates: vi.fn(),
	upsertBeatmapLeaders: vi.fn()
}));
const tournamentServiceMock = vi.hoisted(() => ({
	listTournaments: vi.fn(),
	getTournamentBySlug: vi.fn(),
	getPlayerTournamentHistory: vi.fn()
}));
const badgeServiceMock = vi.hoisted(() => ({
	getPlayerBadges: vi.fn()
}));

vi.mock('#lib/services/userService.ts', () => userServiceMock);
vi.mock('#lib/services/leaderboardService.ts', () => leaderboardServiceMock);
vi.mock('#lib/services/osudroidApi.ts', () => osudroidApiMock);
vi.mock('#lib/services/beatmaps/fetchBeatmaps.ts', () => fetchBeatmapsMock);
vi.mock('#lib/services/osuApi.ts', () => osuApiMock);
vi.mock('#lib/services/analyticsStore.ts', () => analyticsStoreMock);
vi.mock('#lib/services/tournamentService.ts', () => tournamentServiceMock);
vi.mock('#lib/services/badgeService.ts', () => badgeServiceMock);

import { GET as getHealth } from './health/+server.ts';
import { GET as getUser } from './users/[id]/+server.ts';
import {
	GET as getUserAnalytics,
	POST as postUserAnalytics
} from './users/[id]/analytics/+server.ts';
import { GET as getUserBadges } from './users/[id]/badges/+server.ts';
import { GET as getUserSimulatedPp } from './users/[id]/simulated-pp/+server.ts';
import { GET as getUserTournaments } from './users/[id]/tournaments/+server.ts';
import { GET as getTournaments } from './tournaments/+server.ts';
import { GET as getTournamentBySlug } from './tournaments/[slug]/+server.ts';
import { POST as postPruneFirsts } from './analytics/prune-firsts/+server.ts';
import { POST as postBeatmapLeaders } from './analytics/leaders/+server.ts';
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

	it('GET /api/users/[id]/simulated-pp validates uid and deduplicates top 100 pp', async () => {
		const bad = await getUserSimulatedPp({
			params: { id: 'abc' }
		} as Parameters<typeof getUserSimulatedPp>[0]);
		expect(bad.status).toBe(400);

		osudroidApiMock.fetchUserTopScoresFromApi.mockResolvedValueOnce([
			{ hash: 'a'.repeat(32), pp: 400 },
			{ hash: 'a'.repeat(32), pp: 350 },
			{ hash: 'b'.repeat(32), pp: 300 }
		]);
		const ok = await getUserSimulatedPp({
			params: { id: '33306' }
		} as Parameters<typeof getUserSimulatedPp>[0]);
		expect(ok.status).toBe(200);
		const body = await ok.json();
		expect(body.simulatedPP).toBeCloseTo(400 + 300 * 0.95, 4);
		expect(osudroidApiMock.fetchUserTopScoresFromApi).toHaveBeenCalledWith('33306', 0);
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

	it('GET/POST /api/users/[id]/analytics validates payloads and delegates to analyticsStore', async () => {
		analyticsStoreMock.getSharedAnalyticsSize.mockReturnValueOnce(null);
		const notFound = await getUserAnalytics({
			params: { id: '42' },
			request: new Request('http://localhost/api/users/42/analytics')
		} as Parameters<typeof getUserAnalytics>[0]);
		expect(notFound.status).toBe(404);

		const badPost = await postUserAnalytics({
			params: { id: '42' },
			request: new Request('http://localhost/api/users/42/analytics', {
				method: 'POST',
				body: JSON.stringify({ mode: 'invalid' })
			})
		} as Parameters<typeof postUserAnalytics>[0]);
		expect(badPost.status).toBe(400);

		const validPayload = {
			mode: 'quick',
			stats: {
				playCount: 1,
				maxCombo: 100,
				maxComboPlay: null,
				highestScore: null,
				grades: { S: 1 },
				hits: { perfect: 10, geki: 2, good: 0, katu: 0, bad: 0, miss: 0 },
				mods: {},
				timeline: {},
				ppTimeline: [],
				mappers: {},
				artists: {},
				firstPlaces: [],
				duplicateHashes: 0
			},
			lastScoreId: 55,
			pagesFetched: 1,
			hashesTotal: 0,
			hashesChecked: 0,
			checkedHashes: [],
			rawPpPlays: [],
			bestScores: {},
			lastUpdated: 1700000000
		};
		const okPost = await postUserAnalytics({
			params: { id: '42' },
			request: new Request('http://localhost/api/users/42/analytics', {
				method: 'POST',
				body: JSON.stringify(validPayload)
			})
		} as Parameters<typeof postUserAnalytics>[0]);
		expect(okPost.status).toBe(200);
		expect(analyticsStoreMock.saveSharedPlayerAnalytics).toHaveBeenCalledTimes(1);
	});

	it('POST /api/analytics/prune-firsts and /api/analytics/leaders validate and store leaders', async () => {
		const badPrune = await postPruneFirsts({
			request: new Request('http://localhost/api/analytics/prune-firsts', {
				method: 'POST',
				body: JSON.stringify({ uid: 0, candidates: [] })
			})
		} as Parameters<typeof postPruneFirsts>[0]);
		expect(badPrune.status).toBe(400);

		analyticsStoreMock.pruneFirstPlaceCandidates.mockReturnValueOnce({
			confirmed: [],
			skipped: ['a'.repeat(32)],
			toVerify: []
		});
		const okPrune = await postPruneFirsts({
			request: new Request('http://localhost/api/analytics/prune-firsts', {
				method: 'POST',
				body: JSON.stringify({
					uid: 42,
					candidates: [{ hash: 'A'.repeat(32), bestScore: 1000 }]
				})
			})
		} as Parameters<typeof postPruneFirsts>[0]);
		expect(okPrune.status).toBe(200);
		expect(await okPrune.json()).toEqual({
			confirmed: [],
			skipped: ['a'.repeat(32)],
			toVerify: []
		});

		analyticsStoreMock.upsertBeatmapLeaders.mockReturnValueOnce(1);
		const okLeaders = await postBeatmapLeaders({
			request: new Request('http://localhost/api/analytics/leaders', {
				method: 'POST',
				body: JSON.stringify({
					leaders: [{ hash: 'b'.repeat(32), topUsername: 'Winner', topScore: 5000 }]
				})
			})
		} as Parameters<typeof postBeatmapLeaders>[0]);
		expect(okLeaders.status).toBe(200);
		expect(await okLeaders.json()).toEqual({ updated: 1 });
	});

	it('GET /api/tournaments and /api/tournaments/[slug] validate params and delegate', async () => {
		const badQuery = await getTournaments({
			url: new URL('http://localhost/api/tournaments?year=bad')
		} as Parameters<typeof getTournaments>[0]);
		expect(badQuery.status).toBe(400);

		tournamentServiceMock.listTournaments.mockReturnValueOnce({
			tournaments: [{ slug: 'oddt-17', name: 'ODDT 17' }],
			years: [2025],
			formats: ['1v1']
		});
		const okList = await getTournaments({
			url: new URL('http://localhost/api/tournaments?year=2025')
		} as Parameters<typeof getTournaments>[0]);
		expect(okList.status).toBe(200);
		expect(tournamentServiceMock.listTournaments).toHaveBeenCalledWith({ year: 2025 });

		const badSlug = await getTournamentBySlug({
			params: { slug: 'BAD SLUG!' }
		} as Parameters<typeof getTournamentBySlug>[0]);
		expect(badSlug.status).toBe(400);

		tournamentServiceMock.getTournamentBySlug.mockReturnValueOnce(null);
		const missing = await getTournamentBySlug({
			params: { slug: 'oddt-99' }
		} as Parameters<typeof getTournamentBySlug>[0]);
		expect(missing.status).toBe(404);
	});

	it('GET /api/users/[id]/badges and /tournaments validate UID and return payloads', async () => {
		badgeServiceMock.getPlayerBadges.mockReturnValueOnce([{ id: 'tournament-oddt-17-1st' }]);
		const badgesRes = await getUserBadges({
			params: { id: '42' },
			url: new URL('http://localhost/api/users/42/badges?username=Asore')
		} as Parameters<typeof getUserBadges>[0]);
		expect(badgesRes.status).toBe(200);
		expect(badgeServiceMock.getPlayerBadges).toHaveBeenCalledWith(
			42,
			'Asore',
			undefined,
			undefined
		);

		tournamentServiceMock.getPlayerTournamentHistory.mockReturnValueOnce([{ slug: 'oddt-17' }]);
		const tourneysRes = await getUserTournaments({
			params: { id: '42' },
			url: new URL('http://localhost/api/users/42/tournaments')
		} as Parameters<typeof getUserTournaments>[0]);
		expect(tourneysRes.status).toBe(200);
		expect(tournamentServiceMock.getPlayerTournamentHistory).toHaveBeenCalledWith(42, undefined);
	});
});
