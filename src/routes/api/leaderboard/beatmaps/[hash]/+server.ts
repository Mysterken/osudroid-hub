import * as v from 'valibot';
import type { RequestHandler } from './$types';
import { fetchBeatmapScoresFromApi } from '#lib/services/osudroidApi.ts';
import { upsertBeatmapLeaders } from '#lib/services/analyticsStore.ts';
import { NotFoundError, ApiError } from '#lib/services/errors/userErrors.ts';
import logger from '#lib/utils/logger.ts';
import { beatmapHashSchema, beatmapScoresQuerySchema } from '#lib/validation/apiSchemas.ts';
import type { BeatmapScore } from '#lib/models/beatmapScore.ts';

function recordTopLeaderSnapshot(hash: string, top: BeatmapScore): void {
	try {
		upsertBeatmapLeaders([
			{
				hash,
				topUid: top.uid ?? null,
				topUsername: top.username ?? null,
				topScore: top.score ?? 0,
				topPp: top.pp ?? null,
				topScoreId: top.id ?? null,
				checkedAt: Math.floor(Date.now() / 1000)
			}
		]);
	} catch (err) {
		logger.warn({ err }, '⚠️ Non-fatal error recording beatmap leader snapshot');
	}
}

function handleBeatmapScoresError(error: unknown): Response {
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

export const GET: RequestHandler = async ({ params, url }) => {
	const parsedHash = v.safeParse(beatmapHashSchema, params.hash);
	if (!parsedHash.success) {
		return Response.json(
			{ error: parsedHash.issues[0]?.message ?? 'Invalid beatmap hash' },
			{ status: 400 }
		);
	}

	const parsedQuery = v.safeParse(beatmapScoresQuerySchema, {
		order: url.searchParams.get('order') ?? undefined,
		page: url.searchParams.get('page') ?? undefined
	});
	if (!parsedQuery.success) {
		return Response.json(
			{ error: parsedQuery.issues[0]?.message ?? 'Invalid query parameters' },
			{ status: 400 }
		);
	}

	const hash = parsedHash.output;
	const { order, page } = parsedQuery.output;

	try {
		logger.info(`🎵 Fetching scores for beatmap hash: ${hash}, order=${order}, page=${page}`);
		const scores = await fetchBeatmapScoresFromApi(hash, order, page);

		if (order === 'score' && page === 0 && scores.length > 0) {
			recordTopLeaderSnapshot(hash, scores[0]);
		}

		return Response.json(scores);
	} catch (error) {
		return handleBeatmapScoresError(error);
	}
};
