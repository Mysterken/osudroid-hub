import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getTournamentBySlug, getTournamentUidAliases } from '#lib/services/tournamentService.ts';

// Reading only `url.origin` keeps this from re-running when the tab or match in the URL changes.
export const load: PageServerLoad = ({ params, url }) => {
	const tournament = getTournamentBySlug(params.slug);
	if (!tournament) error(404, 'Tournament not found');

	return {
		tournament,
		uidAliases: getTournamentUidAliases(tournament),
		origin: url.origin
	};
};
