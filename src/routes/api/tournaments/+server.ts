import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { tournamentsQuerySchema } from '#lib/validation/apiSchemas.ts';
import { listTournaments } from '#lib/services/tournamentService.ts';

export const GET: RequestHandler = ({ url }) => {
	const rawParams: Record<string, string> = {};
	for (const key of ['year', 'format', 'q']) {
		const val = url.searchParams.get(key);
		if (val !== null && val !== '') {
			rawParams[key] = val;
		}
	}

	const parsed = v.safeParse(tournamentsQuerySchema, rawParams);
	if (!parsed.success) {
		return Response.json(
			{ error: parsed.issues[0]?.message ?? 'Invalid query parameters' },
			{ status: 400 }
		);
	}

	return Response.json(listTournaments(parsed.output), {
		headers: {
			'Cache-Control': 'public, max-age=60, stale-while-revalidate=300'
		}
	});
};
