import { OSU_CLIENT_ID, OSU_CLIENT_SECRET } from '$app/env/private';
import { ApiError, MissingError, NotFoundError } from '#lib/services/errors/osuApiError.ts';
import { httpGetJson, httpPostForm, isHttpError } from '#lib/utils/httpClient.ts';
import type { BeatmapExtended } from '#lib/models/osuApi/beatmap.ts';
import logger from '#lib/utils/logger.ts';
import { wrapCache } from '#lib/services/cache.ts';

const API_BASE_URL = 'https://osu.ppy.sh/api/v2';
const TOKEN_URL = 'https://osu.ppy.sh/oauth/token';

// Global variables to store the token and expiry time
let osuAccessToken: string | null = null;
let tokenExpiry: number | null = null;

async function callApi<T>(url: string): Promise<T> {
	const token = await refreshTokenIfNeeded();

	return httpGetJson<T>(url, {
		headers: {
			'Content-Type': 'application/json',
			Accept: 'application/json',
			Authorization: `Bearer ${token}`
		}
	});
}

interface OsuTokenResponse {
	access_token: string;
	expires_in: number;
}

/**
 * Get a new osu! API token and store it.
 */
async function fetchNewToken(): Promise<string> {
	logger.info('Fetching new osu! API token...');

	const params = new URLSearchParams({
		grant_type: 'client_credentials',
		client_id: OSU_CLIENT_ID ?? '',
		client_secret: OSU_CLIENT_SECRET ?? '',
		scope: 'public'
	});

	const data = await httpPostForm<OsuTokenResponse>(TOKEN_URL, params, {
		headers: {
			Accept: 'application/json'
		}
	});

	osuAccessToken = data.access_token;
	tokenExpiry = Date.now() + data.expires_in * 1000; // Convert seconds to milliseconds

	logger.info('New osu! API token acquired.');

	return osuAccessToken;
}

/**
 * Ensures the osu! API token is valid, refreshing it if needed.
 */
export async function refreshTokenIfNeeded(): Promise<string> {
	if (!osuAccessToken || !tokenExpiry || Date.now() >= tokenExpiry) {
		return await fetchNewToken();
	}
	return osuAccessToken;
}

/**
 * Lookup a beatmap using the osu! API.
 */
export async function lookupBeatmap(filename?: string, hash?: string): Promise<BeatmapExtended> {
	let query: string;

	if (hash) {
		query = `checksum=${encodeURIComponent(hash)}`;
	} else if (filename) {
		const decodedFilename = decodeURIComponent(filename)
			.replace(/[/?:*"]/g, '') // Remove /, ?, :, *, "
			.replace(/&/g, '%26') // Replace & with %26
			.replace(/#/g, '%23'); // Replace # with %23

		query = `filename=${decodedFilename}.osu`;
	} else {
		throw new MissingError('No filename or checksum provided for beatmap lookup');
	}

	try {
		logger.info(`Looking up beatmap with ${hash ? 'checksum' : 'filename'}: ${hash || filename}`);
		return await callApi<BeatmapExtended>(`${API_BASE_URL}/beatmaps/lookup?${query}`);
	} catch (error: unknown) {
		if (isHttpError(error)) {
			const status = error.status;

			if (status === 404) {
				logger.warn(`🔍 Beatmap ${filename || hash} not found.`);
				throw new NotFoundError(`Beatmap ${filename || hash} not found`);
			}

			logger.error({ error }, '❌ osu! API error');
			throw new ApiError(`osu! API request failed with status ${status}`);
		}

		logger.error({ error }, '❌ Unexpected error fetching beatmap');
		throw new ApiError(`Unexpected error fetching beatmap ${filename || hash}`);
	}
}

/**
 * Fetch multiple beatmaps by ID using the osu! API.
 * @param ids Array of beatmap IDs (up to 50)
 */
export async function getBeatmaps(ids: number[]): Promise<BeatmapExtended[]> {
	if (!Array.isArray(ids) || ids.length === 0) {
		throw new MissingError('No beatmap IDs provided');
	}
	if (ids.length > 50) {
		throw new ApiError('Too many beatmap IDs. Maximum is 50.');
	}

	const query = ids.map((id) => `ids[]=${id}`).join('&');

	try {
		const data = await callApi<{ beatmaps: BeatmapExtended[] }>(
			`${API_BASE_URL}/beatmaps?${query}`
		);
		return data.beatmaps;
	} catch (error: unknown) {
		if (isHttpError(error)) {
			const status = error.status;
			logger.error({ error }, '❌ osu! API error');
			throw new ApiError(`osu! API request failed with status ${status}`);
		}

		logger.error({ error }, '❌ Unexpected error fetching beatmaps');
		throw new ApiError(`Unexpected error fetching beatmaps`);
	}
}

/**
 * Fetch beatmapset by ID using the osu! API.
 * @param beatmapsetId Beatmapset ID
 */
export async function getBeatmapset(beatmapsetId: number): Promise<BeatmapExtended> {
	const key = `osu:beatmapset:${beatmapsetId}`;
	const ttl = 60 * 60 * 1000; // 1 hour

	return wrapCache(key, ttl, async () => {
		if (!beatmapsetId) {
			throw new MissingError('No beatmapset ID provided');
		}
		try {
			logger.info(`🎵 Fetching beatmapset by ID: ${beatmapsetId}`);
			return await callApi<BeatmapExtended>(`${API_BASE_URL}/beatmapsets/${beatmapsetId}`);
		} catch (error: unknown) {
			if (isHttpError(error)) {
				const status = error.status;

				if (status === 404) {
					logger.warn(`🔍 Beatmapset ${beatmapsetId} not found.`);
					throw new NotFoundError(`Beatmapset ${beatmapsetId} not found`);
				}

				logger.error({ error }, '❌ osu! API error');
				throw new ApiError(`osu! API request failed with status ${status}`);
			}

			logger.error({ error }, '❌ Unexpected error fetching beatmapset');
			throw new ApiError(`Unexpected error fetching beatmapset ${beatmapsetId}`);
		}
	});
}
