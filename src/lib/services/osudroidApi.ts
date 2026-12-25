import { httpGetJson, isHttpError } from '#lib/utils/httpClient.ts';
import { parsePlayerFromApi } from '#lib/models/player.ts';
import { ApiError, NotFoundError } from '#lib/services/errors/userErrors.ts';
import logger from '#lib/utils/logger.ts';
import type { BeatmapScore } from '#lib/models/beatmapScore.ts';
import { wrapCache } from '#lib/services/cache.ts';
import {
	observeBeatmapScores,
	observeLeaderboard,
	observePlayerScores,
	observeProfile
} from '#lib/services/medals/observe.ts';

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
			observeProfile(data);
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
			observeProfile(data);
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
			const leaderboard = await httpGetJson<ApiLeaderboardResponse>(
				`${API_BASE_URL}/leaderboard/type=${encodeURIComponent(type)}/region=${encodeURIComponent(region)}/page=${page}/limit=${limit}`
			);
			observeLeaderboard(leaderboard.Results, { type, region, page, limit });
			return leaderboard;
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

async function enrichScoreModsFromGameLeaderboard(
	hash: string,
	order: 'sid' | 'date' | 'score' | 'pp',
	scores: BeatmapScore[]
): Promise<BeatmapScore[]> {
	try {
		const type = order === 'pp' ? 'pp' : 'score';
		const leaderboard = await fetchBeatmapLeaderboardFromGameApi(hash, type);
		const modsByScoreId = new Map<number, BeatmapScore['mods']>();

		for (const play of leaderboard.Top50Plays ?? []) {
			if (Array.isArray(play.Mods)) {
				modsByScoreId.set(play.ScoreId, play.Mods as BeatmapScore['mods']);
			}
		}

		if (modsByScoreId.size === 0) return scores;

		return scores.map((score) => {
			if (score.mods != null) return score;
			const mods = modsByScoreId.get(score.id);
			return mods ? { ...score, mods } : score;
		});
	} catch (error) {
		logger.warn({ error, hash }, '⚠️ Non-fatal error enriching beatmap score mods');
		return scores;
	}
}

function handleScoreSearchError(error: unknown, context: string): never {
	if (isHttpError(error)) {
		const status = error.status;
		if (status === 404) {
			logger.warn(`🔍 Scores not found for ${context}`);
			throw new NotFoundError(`Scores not found for ${context}`);
		}
		logger.error({ error }, `❌ osu!droid API error`);
		throw new ApiError(`osu!droid API request failed with status ${status}`);
	}
	logger.error({ error }, `❌ Unexpected error fetching scores for ${context}`);
	throw new ApiError(`Unexpected error fetching scores for ${context}`);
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
			const scores = await httpGetJson<BeatmapScore[]>(`${API_BASE_URL}/score-search`, {
				params: { hash, order, page }
			});

			const enriched =
				page === 0 && scores.some((score) => score.mods == null)
					? await enrichScoreModsFromGameLeaderboard(hash, order, scores)
					: scores;
			observeBeatmapScores(enriched, order, page);
			return enriched;
		} catch (error: unknown) {
			handleScoreSearchError(error, `hash ${hash}`);
		}
	});
}

export async function fetchUserTopScoresFromApi(
	uid: string,
	page: number = 0
): Promise<BeatmapScore[]> {
	const key = `osudroid:user:topscores:${uid}:page=${page}`;
	const ttl = 15 * 60 * 1000; // 15 minutes

	return wrapCache(key, ttl, async () => {
		try {
			logger.debug(`Fetching top scores from osu!droid API: uid=${uid}, page=${page}`);
			const scores = await httpGetJson<BeatmapScore[]>(`${API_BASE_URL}/score-search`, {
				params: { uid, order: 'pp', page }
			});
			observePlayerScores(Number(uid), scores);
			return scores;
		} catch (error: unknown) {
			handleScoreSearchError(error, `uid ${uid}`);
		}
	});
}

/** One page of a player's best scores, newest first. */
export async function fetchUserScoresByDate(uid: number, page: number): Promise<BeatmapScore[]> {
	const key = `osudroid:user:datescores:${uid}:page=${page}`;
	const ttl = 15 * 60 * 1000; // 15 minutes

	return wrapCache(key, ttl, async () => {
		try {
			logger.debug(`Fetching scores by date from osu!droid API: uid=${uid}, page=${page}`);
			const scores = await httpGetJson<BeatmapScore[]>(`${API_BASE_URL}/score-search`, {
				params: { uid, order: 'date', page }
			});
			if (!Array.isArray(scores)) throw new ApiError('Unexpected score-search response');
			observePlayerScores(uid, scores);
			return scores;
		} catch (error: unknown) {
			handleScoreSearchError(error, `uid ${uid}`);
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
