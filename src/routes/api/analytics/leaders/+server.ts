import * as v from 'valibot';
import type { RequestHandler } from './$types';
import { upsertBeatmapLeaders } from '#lib/services/analyticsStore.ts';
import logger from '#lib/utils/logger.ts';
import { beatmapLeadersReportSchema } from '#lib/validation/apiSchemas.ts';

export const POST: RequestHandler = async ({ request }) => {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
	}

	const parsed = v.safeParse(beatmapLeadersReportSchema, body);
	if (!parsed.success) {
		return Response.json(
			{ error: parsed.issues[0]?.message ?? 'Invalid leaders payload' },
			{ status: 400 }
		);
	}

	const nowSeconds = Math.floor(Date.now() / 1000);
	try {
		const updated = upsertBeatmapLeaders(
			parsed.output.leaders.map((leader) => ({
				...leader,
				checkedAt: nowSeconds
			}))
		);
		return Response.json({ updated });
	} catch (err) {
		logger.error({ err }, '❌ Failed to record beatmap leaders');
		return Response.json({ error: 'Failed to record leaders' }, { status: 500 });
	}
};
