import * as v from 'valibot';
import type { RequestHandler } from '@sveltejs/kit';
import { getBeatmapset } from '#lib/services/osuApi.ts';
import { NotFoundError } from '#lib/services/errors/osuApiError.ts';
import logger from '#lib/utils/logger.ts';
import { beatmapsetIdSchema } from '#lib/validation/apiSchemas.ts';

const createFallbackBeatmapset = () => ({
	id: 0,
	title: 'Unknown Title',
	artist: 'Unknown Artist',
	creator: 'Unknown Mapper',
	status: 'graveyard',
	covers: {},
	beatmaps: []
});

export const GET: RequestHandler = async ({ params }) => {
	const parsed = v.safeParse(beatmapsetIdSchema, params.beatmapsetId ?? '');
	if (!parsed.success) {
		return Response.json(
			{ error: parsed.issues[0]?.message ?? 'Invalid beatmapset ID' },
			{ status: 400 }
		);
	}

	const beatmapsetId = parsed.output;

	if (beatmapsetId === 0) {
		logger.info('📦 Returning fallback mock beatmapset for ID 0');
		return Response.json(createFallbackBeatmapset());
	}

	try {
		logger.info(`📦 Fetching beatmapset by ID: ${beatmapsetId}`);
		const beatmapset = await getBeatmapset(beatmapsetId);

		if (!beatmapset) {
			return Response.json({ error: 'Beatmapset not found' }, { status: 404 });
		}

		return Response.json(beatmapset);
	} catch (error) {
		if (error instanceof NotFoundError) {
			return Response.json({ error: 'Beatmapset not found' }, { status: 404 });
		}

		logger.error({ error }, '❌ Failed to fetch beatmapset');
		return Response.json({ error: 'Failed to fetch beatmapset' }, { status: 500 });
	}
};
