import * as v from 'valibot';
import type { RequestHandler } from './$types';
import { pruneFirstPlaceCandidates } from '#lib/services/analyticsStore.ts';
import logger from '#lib/utils/logger.ts';
import { pruneFirstsBodySchema } from '#lib/validation/apiSchemas.ts';

export const POST: RequestHandler = async ({ request }) => {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
	}

	const parsed = v.safeParse(pruneFirstsBodySchema, body);
	if (!parsed.success) {
		return Response.json(
			{ error: parsed.issues[0]?.message ?? 'Invalid prune-firsts payload' },
			{ status: 400 }
		);
	}

	try {
		const result = pruneFirstPlaceCandidates(parsed.output.uid, parsed.output.candidates);
		return Response.json(result);
	} catch (err) {
		logger.error({ err }, '❌ Failed to prune #1 candidates');
		return Response.json({ error: 'Failed to prune candidates' }, { status: 500 });
	}
};
