import { OSU_CLIENT_ID, OSU_CLIENT_SECRET } from '$app/env/private';
import { ApiError, MissingError, NotFoundError } from '#lib/services/errors/osuApiError.ts';
import { httpGetJson, httpPostForm, isHttpError } from '#lib/utils/httpClient.ts';
import type { BeatmapExtended, BeatmapsetExtended } from '#lib/models/osuApi/beatmap.ts';
import logger from '#lib/utils/logger.ts';
import { wrapCache } from '#lib/services/cache.ts';

const API_BASE_URL = 'https://osu.ppy.sh/api/v2';
const TOKEN_URL = 'https://osu.ppy.sh/oauth/token';
const TOKEN_EXPIRY_BUFFER_MS = 60_000;
const LOOKUP_CACHE_TTL_MS = 60 * 60 * 1000;

let osuAccessToken: string | null = null;
let tokenExpiry: number | null = null;
let tokenRefreshPromise: Promise<string> | null = null;

/**
 * Reset the cached OAuth token state (primarily for tests).
 */
export function resetOsuTokenCache(): void {
	osuAccessToken = null;
	tokenExpiry = null;
	tokenRefreshPromise = null;
}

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

async function fetchNewToken(): Promise<string> {
	if (!OSU_CLIENT_ID || !OSU_CLIENT_SECRET) {
		throw new ApiError('osu! API credentials are not configured');
	}

	logger.info('Fetching new osu! API token...');

	const params = new URLSearchParams({
		grant_type: 'client_credentials',
		client_id: OSU_CLIENT_ID,
		client_secret: OSU_CLIENT_SECRET,
		scope: 'public'
	});

	const data = await httpPostForm<OsuTokenResponse>(TOKEN_URL, params, {
		headers: {
			Accept: 'application/json'
		}
	});

	osuAccessToken = data.access_token;
	tokenExpiry = Date.now() + data.expires_in * 1000;

	logger.info('New osu! API token acquired.');

	return osuAccessToken;
}

/**
 * Ensures the osu! API token is valid, coalescing concurrent refresh calls.
 */
export async function refreshTokenIfNeeded(): Promise<string> {
	if (osuAccessToken && tokenExpiry && Date.now() < tokenExpiry - TOKEN_EXPIRY_BUFFER_MS) {
		return osuAccessToken;
	}

	if (!tokenRefreshPromise) {
		tokenRefreshPromise = fetchNewToken().finally(() => {
			tokenRefreshPromise = null;
		});
	}

	return tokenRefreshPromise;
}

function safeDecodeFilename(raw: string): string {
	try {
		return decodeURIComponent(raw);
	} catch {
		return raw;
	}
}

/**
 * Lookup a beatmap using the osu! API.
 */
export async function lookupBeatmap(filename?: string, hash?: string): Promise<BeatmapExtended> {
	const params = new URLSearchParams();
	let cacheKey: string;

	if (hash) {
		params.set('checksum', hash);
		cacheKey = `osu:beatmap:lookup:hash:${hash.toLowerCase()}`;
	} else if (filename) {
		const sanitizedFilename = `${safeDecodeFilename(filename).replace(/[/?:*"]/g, '')}.osu`;
		params.set('filename', sanitizedFilename);
		cacheKey = `osu:beatmap:lookup:file:${sanitizedFilename}`;
	} else {
		throw new MissingError('No filename or checksum provided for beatmap lookup');
	}

	return wrapCache(cacheKey, LOOKUP_CACHE_TTL_MS, async () => {
		try {
			logger.info(`Looking up beatmap with ${hash ? 'checksum' : 'filename'}: ${hash || filename}`);
			return await callApi<BeatmapExtended>(`${API_BASE_URL}/beatmaps/lookup?${params.toString()}`);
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

			if (error instanceof ApiError) throw error;

			logger.error({ error }, '❌ Unexpected error fetching beatmap');
			throw new ApiError(`Unexpected error fetching beatmap ${filename || hash}`);
		}
	});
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

	const query = ids.map((id) => `ids[]=${encodeURIComponent(String(id))}`).join('&');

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

		if (error instanceof ApiError) throw error;

		logger.error({ error }, '❌ Unexpected error fetching beatmaps');
		throw new ApiError(`Unexpected error fetching beatmaps`);
	}
}

/**
 * Fetch beatmapset by ID using the osu! API.
 * @param beatmapsetId Beatmapset ID
 */
export async function getBeatmapset(beatmapsetId: number): Promise<BeatmapsetExtended> {
	const key = `osu:beatmapset:${beatmapsetId}`;
	const ttl = 60 * 60 * 1000; // 1 hour

	return wrapCache(key, ttl, async () => {
		if (!beatmapsetId) {
			throw new MissingError('No beatmapset ID provided');
		}
		try {
			logger.info(`🎵 Fetching beatmapset by ID: ${beatmapsetId}`);
			return await callApi<BeatmapsetExtended>(`${API_BASE_URL}/beatmapsets/${beatmapsetId}`);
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

			if (error instanceof ApiError) throw error;

			logger.error({ error }, '❌ Unexpected error fetching beatmapset');
			throw new ApiError(`Unexpected error fetching beatmapset ${beatmapsetId}`);
		}
	});
}
