import * as v from 'valibot';
import type { RequestHandler } from './$types';
import {
	getSharedPlayerAnalytics,
	saveSharedPlayerAnalytics
} from '#lib/services/analyticsStore.ts';
import { addPart, clientKey, takeUpload, tooComplex } from '#lib/services/analyticsUpload.ts';
import { dateFromScan } from '#lib/services/medals/dating.ts';
import type { AnalyticsStats } from '#lib/models/analytics.ts';
import logger from '#lib/utils/logger.ts';
import {
	sharedAnalyticsSaveSchema,
	uidSchema,
	uploadPartSchema
} from '#lib/validation/apiSchemas.ts';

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

const invalid = (error: string, status = 400) => Response.json({ error }, { status });

/** Check a whole snapshot, then store it and date medals from it. */
function saveSnapshot(uid: number, body: unknown): Response {
	// Only the first issue is reported
	const parsedBody = v.safeParse(sharedAnalyticsSaveSchema, body, { abortEarly: true });
	if (!parsedBody.success) {
		return invalid(parsedBody.issues[0]?.message ?? 'Invalid analytics payload');
	}

	try {
		// The stored totals are taken from the content
		const { bestScores, checkedHashes, lastScoreId, hashesChecked } = parsedBody.output;
		const highestId = Object.values(bestScores).reduce((max, b) => Math.max(max, b.id ?? 0), 0);
		const stored = saveSharedPlayerAnalytics({
			uid,
			...parsedBody.output,
			lastScoreId: Math.min(lastScoreId, highestId),
			hashesChecked: Math.min(hashesChecked, checkedHashes.length),
			stats: parsedBody.output.stats as unknown as AnalyticsStats
		});
		// Not awaited: saving the snapshot must not wait on upstream
		// Only what dating needs is kept while it waits
		const scores = Object.values(parsedBody.output.bestScores);
		void dateFromScan(
			uid,
			scores.map(({ score, date }) => ({ score, date }))
		);
		// Said, so that the visitor is not told their scan was shared when it was not
		if (stored === false) return invalid('A more complete snapshot is already stored', 409);
		return Response.json({ ok: true });
	} catch (err) {
		logger.error({ err }, `❌ Failed to save shared analytics for UID ${uid}`);
		return invalid('Failed to persist analytics', 500);
	}
}

/** A small snapshot comes as one JSON body; a big one in parts, named by the query string. */
export const POST: RequestHandler = async ({ params, request, url, getClientAddress }) => {
	const parsedUid = v.safeParse(uidSchema, params.id);
	if (!parsedUid.success) {
		return invalid(parsedUid.issues[0]?.message ?? 'Invalid user ID');
	}
	const uid = Number(parsedUid.output);
	const client = clientKey(getClientAddress, request.headers);
	let text: string;

	if (url?.searchParams.has('upload')) {
		const query = v.safeParse(uploadPartSchema, Object.fromEntries(url.searchParams));
		if (!query.success) return invalid('Invalid upload part');
		const { upload, part, parts } = query.output;
		let bytes: Uint8Array;
		try {
			bytes = new Uint8Array(await request.arrayBuffer());
		} catch {
			return invalid('Upload part too large', 413);
		}
		const result = addPart(client, uid, upload, part, parts, bytes);
		if ('error' in result) return invalid(result.error, result.status);
		if (!result.done) return Response.json({ ok: true });
		text = result.json;
	} else {
		if (!takeUpload(client)) return invalid('Too many uploads', 429);
		try {
			text = await request.text();
		} catch {
			return invalid('Request body too large', 413);
		}
	}

	if (tooComplex(text)) return invalid('Snapshot too complex', 413);
	let body: unknown;
	try {
		body = JSON.parse(text);
	} catch {
		return invalid('Invalid JSON body');
	}
	return saveSnapshot(uid, body);
};
