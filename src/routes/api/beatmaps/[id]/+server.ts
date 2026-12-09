import * as v from 'valibot';
import type { RequestHandler } from '@sveltejs/kit';
import { getBeatmaps, lookupBeatmap } from '#lib/services/osuApi.ts';
import { NotFoundError } from '#lib/services/errors/osuApiError.ts';
import logger from '#lib/utils/logger.ts';
import { beatmapHashSchema, beatmapIdOrHashSchema } from '#lib/validation/apiSchemas.ts';

const createFallbackBeatmap = (hash: string) => ({
	id: hash,
	beatmapset_id: 0,
	checksum: hash,
	version: 'Unknown Difficulty',
	difficulty_rating: 0,
	status: 'graveyard',
	beatmapset: {
		title: 'Unknown Title',
		artist: 'Unknown Artist',
		creator: 'Unknown Mapper',
		covers: {}
	}
});

export const GET: RequestHandler = async ({ params }) => {
	const parsed = v.safeParse(beatmapIdOrHashSchema, params.id ?? '');
	if (!parsed.success) {
		return Response.json(
			{
				error:
					parsed.issues[0]?.message ??
					'Invalid beatmap identifier. Must be a numeric beatmap ID or 32-char MD5 hash.'
			},
			{ status: 400 }
		);
	}

	const identifier = parsed.output;
	const isHash = v.safeParse(beatmapHashSchema, identifier).success;

	try {
		if (isHash) {
			logger.info(`🎵 Fetching beatmap by hash: ${identifier}`);

			try {
				const beatmap = await lookupBeatmap(undefined, identifier);
				return Response.json(beatmap || createFallbackBeatmap(identifier));
			} catch (error) {
				if (error instanceof NotFoundError) {
					return Response.json(createFallbackBeatmap(identifier));
				}

				logger.error({ error }, '❌ Failed to fetch beatmap');
				return Response.json({ error: 'Failed to fetch beatmap' }, { status: 500 });
			}
		}

		const id = parseInt(identifier, 10);
		logger.info(`🎵 Fetching beatmap by ID: ${id}`);

		const beatmaps = await getBeatmaps([id]);

		if (!beatmaps || beatmaps.length === 0) {
			return Response.json({ error: 'Beatmap not found' }, { status: 404 });
		}

		return Response.json(beatmaps[0]);
	} catch (error) {
		if (error instanceof NotFoundError) {
			return Response.json({ error: 'Beatmap not found' }, { status: 404 });
		}

		logger.error({ error }, '❌ Failed to fetch beatmap');
		return Response.json({ error: 'Failed to fetch beatmap' }, { status: 500 });
	}
};
