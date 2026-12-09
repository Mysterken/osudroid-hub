import type { RequestHandler } from './$types';
import { fetchBeatmapScoresFromApi } from '#lib/services/osudroidApi.ts';
import { NotFoundError, ApiError } from '#lib/services/errors/userErrors.ts';
import { wrapCache } from '#lib/services/cache.ts';
import logger from '#lib/utils/logger.ts';

export const GET: RequestHandler = async ({ params, url }) => {
	const rawHash = String(params.hash ?? '').trim();
	const order = (url.searchParams.get('order') ?? 'score') as 'sid' | 'date' | 'score' | 'pp';
	const page = parseInt(url.searchParams.get('page') ?? '0', 10);

	// Validate MD5-style hex
	const md5hex = /^[a-fA-F0-9]{32}$/;
	if (!md5hex.test(rawHash)) {
		return Response.json(
			{ error: 'Invalid beatmap hash. Must be a 32-character hexadecimal MD5 string.' },
			{ status: 400 }
		);
	}

	// Normalize hash to lowercase for consistent caching and downstream requests
	const hash = rawHash.toLowerCase();

	try {
		const cacheKey = `beatmapScores:${hash}:${order}:${page}`;

		const scores = await wrapCache(cacheKey, 5 * 60 * 1000, async () => {
			logger.info(`🎵 Fetching scores for beatmap hash: ${hash}, order=${order}, page=${page}`);
			return await fetchBeatmapScoresFromApi(hash, order, page);
		});

		return Response.json(scores);
	} catch (error) {
		if (error instanceof NotFoundError) {
			return Response.json([], { status: 200 });
		}
		if (error instanceof ApiError) {
			logger.error({ error }, '❌ osu!droid API error fetching beatmap scores');
			return Response.json({ error: 'Failed to fetch beatmap scores' }, { status: 502 });
		}
		logger.error({ error }, '❌ Unexpected error fetching beatmap scores');
		return Response.json({ error: 'Internal server error' }, { status: 500 });
	}
};
