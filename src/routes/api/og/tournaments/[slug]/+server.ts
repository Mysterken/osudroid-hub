import * as v from 'valibot';
import type { RequestHandler } from './$types';
import { getOrRenderMatchOgImage } from '#lib/services/og/matchOgImage.ts';
import { getTournamentBySlug } from '#lib/services/tournamentService.ts';
import { matchOgQuerySchema, tournamentSlugSchema } from '#lib/validation/apiSchemas.ts';

export const GET: RequestHandler = async ({ params, url }) => {
	const slugResult = v.safeParse(tournamentSlugSchema, params.slug);
	if (!slugResult.success) {
		return Response.json({ error: 'Invalid tournament slug.' }, { status: 400 });
	}

	const queryResult = v.safeParse(matchOgQuerySchema, {
		match: url.searchParams.get('match') ?? ''
	});
	if (!queryResult.success) {
		return Response.json({ error: 'Invalid or missing match parameter.' }, { status: 400 });
	}

	const tournament = getTournamentBySlug(slugResult.output);
	if (!tournament) {
		return Response.json({ error: 'Tournament not found.' }, { status: 404 });
	}

	const matchId = queryResult.output.match;
	const match = (tournament.matches ?? []).find(
		(m) => m.id?.toLowerCase() === matchId.toLowerCase()
	);
	if (!match) {
		return Response.json({ error: 'Match not found.' }, { status: 404 });
	}

	const png = await getOrRenderMatchOgImage(tournament, match);
	return new Response(new Uint8Array(png), {
		headers: {
			'Content-Type': 'image/png',
			'Cache-Control': 'public, max-age=86400'
		}
	});
};
