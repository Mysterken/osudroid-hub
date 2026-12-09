import { httpGetJson, isHttpError } from '#lib/utils/httpClient.ts';
import { parsePlayerFromApi } from '#lib/models/player.ts';
import { ApiError, NotFoundError } from '#lib/services/errors/userErrors.ts';
import logger from '#lib/utils/logger.ts';
import type { BeatmapScore } from '#lib/models/beatmapScore.ts';
import { wrapCache } from '#lib/services/cache.ts';

const API_BASE_URL = 'https://new.osudroid.moe/api2/frontend';
const GAME_API_BASE_URL = 'https://new.osudroid.moe/api2/game';

export interface GameLeaderboardPlay {
	Rank: number;
	ScoreId: number;
	Username: string;
	Mods: Record<string, unknown> | unknown[];
	MapTotalScore: number;
	MapCombo: number;
	MapRank: string;
	MapAccuracy: number;
	MapPP: number;
	AvatarUrl?: string;
}

export interface GameLeaderboardResponse {
	MapHash: string;
	Type: 'score' | 'pp';
	Top50Plays: GameLeaderboardPlay[];
	PersonalBest?: (Omit<GameLeaderboardPlay, 'Rank'> & { LeaderboardRank: number }) | null;
}

export interface ApiLeaderboardPlayer {
	UserId: number;
	Username: string;
	OverallPP?: number;
	OverallScore?: number;
	OverallPlaycount: number;
	OverallAccuracy: number;
	Region: string;
}

export interface ApiLeaderboardResponse {
	TotalPages: number;
	CurrentPage: number;
	Results: ApiLeaderboardPlayer[];
}

export async function fetchUserFromApi(uid: string) {
	const key = `osudroid:user:uid:${uid}`;
	const ttl = 2 * 60 * 1000; // 2 minutes

	return wrapCache(key, ttl, async () => {
		try {
			logger.debug(`Fetching user by UID from osu!droid API: ${uid}`);
			const data = await httpGetJson<Parameters<typeof parsePlayerFromApi>[0]>(
				`${API_BASE_URL}/profile-uid/${encodeURIComponent(uid)}`
			);
			return parsePlayerFromApi(data);
		} catch (error: unknown) {
			// same error handling as before
			if (isHttpError(error)) {
				const status = error.status;
				if (status === 404) {
					logger.warn(`🔍 User ${uid} not found in API.`);
					throw new NotFoundError(`User ${uid} not found in API`);
				}
				logger.error({ error }, `❌ osu!droid API error`);
				throw new ApiError(`osu!droid API request failed with status ${status}`);
			}
			logger.error({ error }, `❌ Unexpected error fetching user ${uid}`);
			throw new ApiError(`Unexpected error fetching user ${uid}`);
		}
	});
}

export async function fetchUserFromApiByUsername(username: string) {
	const key = `osudroid:user:username:${username.toLowerCase()}`;
	const ttl = 2 * 60 * 1000; // 2 minutes

	return wrapCache(key, ttl, async () => {
		try {
			logger.debug(`Fetching user by username from osu!droid API: ${username}`);
			const data = await httpGetJson<Parameters<typeof parsePlayerFromApi>[0]>(
				`${API_BASE_URL}/profile-username/${encodeURIComponent(username)}`
			);
			return parsePlayerFromApi(data);
		} catch (error: unknown) {
			if (isHttpError(error)) {
				const status = error.status;

				if (status === 404) {
					logger.warn(`🔍 User ${username} not found in API.`);
					throw new NotFoundError(`User ${username} not found in API`);
				}

				logger.error({ error }, `❌ osu!droid API error`);
				throw new ApiError(`osu!droid API request failed with status ${status}`);
			}

			logger.error({ error }, `❌ Unexpected error fetching user ${username}`);
			throw new ApiError(`Unexpected error fetching user ${username}`);
		}
	});
}

export async function fetchLeaderboardFromApi(
	type: string,
	region: string,
	page: number,
	limit: number
) {
	const key = `osudroid:leaderboard:${type}:${region}:p${page}:l${limit}`;
	const ttl = 3 * 60 * 1000; // 3 minutes

	return wrapCache(key, ttl, async () => {
		try {
			logger.debug(
				`Fetching leaderboard from osu!droid API: ${type}, ${region}, ${page}, ${limit}`
			);
			return await httpGetJson<ApiLeaderboardResponse>(
				`${API_BASE_URL}/leaderboard/type=${encodeURIComponent(type)}/region=${encodeURIComponent(region)}/page=${page}/limit=${limit}`
			);
		} catch (error: unknown) {
			if (isHttpError(error)) {
				const status = error.status;
				if (status === 404) {
					logger.warn(
						`🔍 Leaderboard not found for type ${type}, region ${region}, page ${page}, limit ${limit}`
					);
					throw new NotFoundError(
						`Leaderboard not found for type ${type}, region ${region}, page ${page}, limit ${limit}`
					);
				}
				logger.error({ error }, `❌ osu!droid API error`);
				throw new ApiError(`osu!droid API request failed with status ${status}`);
			}
			logger.error({ error }, `❌ Unexpected error fetching leaderboard ${type} ${region}`);
			throw new ApiError(`Unexpected error fetching leaderboard ${type} ${region}`);
		}
	});
}

export async function fetchBeatmapScoresFromApi(
	hash: string,
	order: 'sid' | 'date' | 'score' | 'pp' = 'score',
	page: number = 0
): Promise<BeatmapScore[]> {
	const key = `osudroid:beatmap:scores:${hash}:order=${order}:page=${page}`;
	const ttl = 5 * 60 * 1000; // 5 minutes

	return wrapCache(key, ttl, async () => {
		try {
			logger.debug(
				`Fetching beatmap scores from osu!droid API: hash=${hash}, order=${order}, page=${page}`
			);
			return await httpGetJson<BeatmapScore[]>(`${API_BASE_URL}/score-search`, {
				params: { hash, order, page }
			});
		} catch (error: unknown) {
			if (isHttpError(error)) {
				const status = error.status;
				if (status === 404) {
					logger.warn(`🔍 Beatmap scores not found for hash ${hash}`);
					throw new NotFoundError(`Beatmap scores not found for hash ${hash}`);
				}
				logger.error({ error }, `❌ osu!droid API error`);
				throw new ApiError(`osu!droid API request failed with status ${status}`);
			}
			logger.error({ error }, `❌ Unexpected error fetching beatmap scores for hash ${hash}`);
			throw new ApiError(`Unexpected error fetching beatmap scores for hash ${hash}`);
		}
	});
}

export async function fetchBeatmapLeaderboardFromGameApi(
	hash: string,
	type: 'score' | 'pp' = 'score',
	uid?: number
): Promise<GameLeaderboardResponse> {
	const key = `osudroid:game:leaderboard:${hash}:${type}:uid=${uid ?? 'none'}`;
	const ttl = 5 * 60 * 1000;

	return wrapCache(key, ttl, async () => {
		try {
			logger.debug(
				`Fetching game beatmap leaderboard from osu!droid API: hash=${hash}, type=${type}, uid=${uid}`
			);
			return await httpGetJson<GameLeaderboardResponse>(`${GAME_API_BASE_URL}/leaderboard/`, {
				params: { hash, type, uid }
			});
		} catch (error: unknown) {
			if (isHttpError(error)) {
				const status = error.status;
				if (status === 404) {
					throw new NotFoundError(`Beatmap leaderboard not found for hash ${hash}`);
				}
				logger.error({ error }, `❌ osu!droid game API error`);
				throw new ApiError(`osu!droid game API request failed with status ${status}`);
			}
			logger.error({ error }, `❌ Unexpected error fetching game leaderboard for hash ${hash}`);
			throw new ApiError(`Unexpected error fetching game leaderboard for hash ${hash}`);
		}
	});
}
