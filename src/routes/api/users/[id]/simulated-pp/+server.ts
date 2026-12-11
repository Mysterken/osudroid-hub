import * as v from 'valibot';
import type { RequestHandler } from './$types';
import { fetchUserTopScoresFromApi } from '#lib/services/osudroidApi.ts';
import { NotFoundError, ApiError } from '#lib/services/errors/userErrors.ts';
import { playUtils } from '#lib/utils/playUtils.ts';
import logger from '#lib/utils/logger.ts';
import { uidSchema } from '#lib/validation/apiSchemas.ts';

export const GET: RequestHandler = async ({ params }) => {
	const parsed = v.safeParse(uidSchema, params.id);
	if (!parsed.success) {
		return Response.json(
			{ error: parsed.issues[0]?.message ?? 'Invalid user ID' },
			{ status: 400 }
		);
	}

	const uid = parsed.output;

	try {
		const scores = await fetchUserTopScoresFromApi(uid, 0);
		const bestByHash = new Map<string, number>();

		for (const score of scores) {
			if (!score.hash || score.pp == null) continue;
			const hash = String(score.hash).toLowerCase().trim();
			const prev = bestByHash.get(hash) ?? 0;
			if (score.pp > prev) {
				bestByHash.set(hash, score.pp);
			}
		}

		const simulatedPP = playUtils.calculateTotalPP(Array.from(bestByHash.values()));
		return Response.json({ simulatedPP }, { headers: { 'Cache-Control': 'public, max-age=300' } });
	} catch (error: unknown) {
		if (error instanceof NotFoundError) {
			return Response.json({ simulatedPP: 0 }, { status: 200 });
		}
		if (error instanceof ApiError) {
			logger.error({ error, uid }, '❌ osu!droid API error computing simulated PP');
			return Response.json({ error: 'Failed to compute simulated PP' }, { status: 502 });
		}
		logger.error({ error, uid }, '❌ Unexpected error computing simulated PP');
		return Response.json({ error: 'Internal server error' }, { status: 500 });
	}
};
