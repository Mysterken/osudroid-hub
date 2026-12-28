import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { tournamentSlugSchema } from '#lib/validation/apiSchemas.ts';
import { getTournamentBanner } from '#lib/services/tournamentService.ts';

export const GET: RequestHandler = ({ params }) => {
	const parsed = v.safeParse(tournamentSlugSchema, params.slug);
	if (!parsed.success) {
		return Response.json({ error: 'Invalid tournament slug.' }, { status: 400 });
	}

	const banner = getTournamentBanner(parsed.output);
	if (!banner) {
		return Response.json({ error: 'Banner not found.' }, { status: 404 });
	}

	return new Response(new Uint8Array(banner), {
		headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=3600' }
	});
};
