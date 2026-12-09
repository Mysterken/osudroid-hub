import type { RequestHandler } from '@sveltejs/kit';
import { batchFetchBeatmaps } from '#lib/services/beatmaps/fetchBeatmaps.ts';
import logger from '#lib/utils/logger.ts';

export const POST: RequestHandler = async ({ request }) => {
	try {
		logger.info('📦 Processing batch beatmap request');
		const { lookups } = await request.json();
		if (!Array.isArray(lookups)) {
			return Response.json({ error: 'lookups must be an array' }, { status: 400 });
		}

		const results = await batchFetchBeatmaps(lookups);

		return Response.json(results);
	} catch (err) {
		logger.error({ err }, '❌ Failed to process batch beatmap request');
		return Response.json({ error: 'Invalid request body' }, { status: 400 });
	}
};
