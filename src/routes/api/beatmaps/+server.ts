import * as v from 'valibot';
import type { RequestHandler } from '@sveltejs/kit';
import { batchFetchBeatmaps } from '#lib/services/beatmaps/fetchBeatmaps.ts';
import logger from '#lib/utils/logger.ts';
import { batchBeatmapsBodySchema } from '#lib/validation/apiSchemas.ts';

export const POST: RequestHandler = async ({ request }) => {
	let body: unknown;
	try {
		body = await request.json();
	} catch (err) {
		logger.error({ err }, '❌ Failed to parse batch beatmap request body');
		return Response.json({ error: 'Invalid request body' }, { status: 400 });
	}

	const parsed = v.safeParse(batchBeatmapsBodySchema, body);
	if (!parsed.success) {
		return Response.json(
			{ error: parsed.issues[0]?.message ?? 'Invalid lookups payload' },
			{ status: 400 }
		);
	}

	if (parsed.output.lookups.length === 0) {
		return Response.json([]);
	}

	try {
		logger.info('📦 Processing batch beatmap request');
		const results = await batchFetchBeatmaps(parsed.output.lookups);
		return Response.json(results);
	} catch (err) {
		logger.error({ err }, '❌ Failed to process batch beatmap request');
		return Response.json({ error: 'Failed to fetch beatmaps' }, { status: 500 });
	}
};
