import type { IncomingMessage } from 'node:http';
import * as v from 'valibot';
import type { RequestHandler } from './$types';
import { saveSharedPlayerAnalytics } from '#lib/services/analyticsStore.ts';
import { forgetSnapshot, openDownload } from '#lib/services/analyticsDownload.ts';
import { addPart, clientKey, takeUpload, tooComplex } from '#lib/services/analyticsUpload.ts';
import { dateFromScan } from '#lib/services/medals/dating.ts';
import { queueFirstCheck } from '#lib/services/medals/firstCheck.ts';
import { queueSetCheck } from '#lib/services/medals/setCheck.ts';
import type { AnalyticsStats } from '#lib/models/analytics.ts';
import logger from '#lib/utils/logger.ts';
import {
	sharedAnalyticsSaveSchema,
	uidSchema,
	uploadPartSchema
} from '#lib/validation/apiSchemas.ts';

export const GET: RequestHandler = async ({ params, request, platform, getClientAddress }) => {
	const parsed = v.safeParse(uidSchema, params.id);
	if (!parsed.success) {
		return Response.json(
			{ error: parsed.issues[0]?.message ?? 'Invalid user ID' },
			{ status: 400 }
		);
	}

	const uid = Number(parsed.output);
	const download = openDownload(uid, clientKey(getClientAddress, request.headers), () =>
		// Reset rather than closed, which also frees what is still unsent
		(platform as { req?: IncomingMessage } | undefined)?.req?.socket.resetAndDestroy()
	);
	if (download.status === 404) {
		return Response.json({ error: 'No shared analytics found' }, { status: 404 });
	}
	if (download.status !== 200) {
		return Response.json(
			{ error: 'Too many downloads' },
			{ status: download.status, headers: { 'Retry-After': '30' } }
		);
	}

	const headers = {
		'Content-Type': 'application/json',
		'Content-Length': String(download.length)
	};
	// A HEAD request is answered by this too, and nothing would ever read its body
	if (request.method === 'HEAD') {
		await download.body.cancel();
		return new Response(null, { headers });
	}
	return new Response(download.body, { headers });
};

const invalid = (error: string, status = 400) => Response.json({ error }, { status });

/** Check a whole snapshot, then store it and date medals from it. */
function saveSnapshot(uid: number, client: string, body: unknown): Response {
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
		if (stored !== false) forgetSnapshot(uid);
		// Not awaited: saving the snapshot must not wait on upstream
		// Only what dating needs is kept while it waits
		const scores = Object.values(parsedBody.output.bestScores);
		void dateFromScan(
			uid,
			scores.map(({ score, date }) => ({ score, date }))
		);
		// A deep scan says where scores sit: a hint only, checked against upstream in the background
		if (parsedBody.output.mode === 'deep') queueSetCheck(uid, client, bestScores);
		queueFirstCheck(uid, client);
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
	return saveSnapshot(uid, client, body);
};
