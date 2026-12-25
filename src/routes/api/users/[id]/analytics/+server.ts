import * as v from 'valibot';
import type { RequestHandler } from './$types';
import {
	getSharedPlayerAnalytics,
	saveSharedPlayerAnalytics
} from '#lib/services/analyticsStore.ts';
import { dateFromScan } from '#lib/services/medals/dating.ts';
import type { AnalyticsStats } from '#lib/models/analytics.ts';
import logger from '#lib/utils/logger.ts';
import { sharedAnalyticsSaveSchema, uidSchema } from '#lib/validation/apiSchemas.ts';

export const GET: RequestHandler = async ({ params }) => {
	const parsed = v.safeParse(uidSchema, params.id);
	if (!parsed.success) {
		return Response.json(
			{ error: parsed.issues[0]?.message ?? 'Invalid user ID' },
			{ status: 400 }
		);
	}

	const uid = Number(parsed.output);
	const record = getSharedPlayerAnalytics(uid);
	if (!record) {
		return Response.json({ error: 'No shared analytics found' }, { status: 404 });
	}

	return Response.json(record);
};

export const POST: RequestHandler = async ({ params, request }) => {
	const parsedUid = v.safeParse(uidSchema, params.id);
	if (!parsedUid.success) {
		return Response.json(
			{ error: parsedUid.issues[0]?.message ?? 'Invalid user ID' },
			{ status: 400 }
		);
	}

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
	}

	const parsedBody = v.safeParse(sharedAnalyticsSaveSchema, body);
	if (!parsedBody.success) {
		return Response.json(
			{ error: parsedBody.issues[0]?.message ?? 'Invalid analytics payload' },
			{ status: 400 }
		);
	}

	const uid = Number(parsedUid.output);
	try {
		saveSharedPlayerAnalytics({
			uid,
			...parsedBody.output,
			stats: parsedBody.output.stats as unknown as AnalyticsStats
		});
		// Not awaited: saving the snapshot must not wait on upstream
		void dateFromScan(uid, Object.values(parsedBody.output.bestScores));
		return Response.json({ ok: true });
	} catch (err) {
		logger.error({ err }, `❌ Failed to save shared analytics for UID ${uid}`);
		return Response.json({ error: 'Failed to persist analytics' }, { status: 500 });
	}
};
