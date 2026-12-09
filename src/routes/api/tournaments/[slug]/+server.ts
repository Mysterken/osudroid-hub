import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { tournamentSlugSchema } from '#lib/validation/apiSchemas.ts';
import { getTournamentBySlug } from '#lib/services/tournamentService.ts';

export const GET: RequestHandler = ({ params }) => {
	const parsed = v.safeParse(tournamentSlugSchema, params.slug);
	if (!parsed.success) {
		return Response.json(
			{ error: parsed.issues[0]?.message ?? 'Invalid tournament slug' },
			{ status: 400 }
		);
	}

	const tournament = getTournamentBySlug(parsed.output);
	if (!tournament) {
		return Response.json({ error: 'Tournament not found' }, { status: 404 });
	}

	return Response.json(tournament, {
		headers: {
			'Cache-Control': 'public, max-age=60, stale-while-revalidate=300'
		}
	});
};
