import * as v from 'valibot';
import type { RequestHandler } from './$types';
import { handleLeaderboardRequest } from '#lib/utils/errorHandler.ts';
import logger from '#lib/utils/logger.ts';
import { getLeaderboard } from '#lib/services/leaderboardService.ts';
import { leaderboardQuerySchema } from '#lib/validation/apiSchemas.ts';

export const GET: RequestHandler = async ({ url }) => {
	const parsed = v.safeParse(leaderboardQuerySchema, {
		type: url.searchParams.get('type') ?? undefined,
		country: url.searchParams.get('country') ?? undefined,
		page: url.searchParams.get('page') ?? undefined,
		limit: url.searchParams.get('limit') ?? undefined
	});

	if (!parsed.success) {
		return Response.json(
			{ error: parsed.issues[0]?.message ?? 'Invalid leaderboard query parameters' },
			{ status: 400 }
		);
	}

	const { type, country, page, limit } = parsed.output;
	logger.info(`🏆 Fetching leaderboard data: ${type}, ${country}, ${page}, ${limit}`);
	return handleLeaderboardRequest(() => getLeaderboard(type, country, page, limit));
};
