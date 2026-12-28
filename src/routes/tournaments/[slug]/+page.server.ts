import { error } from '@sveltejs/kit';
import { m } from '#lib/paraglide/messages.js';
import type { PageServerLoad } from './$types';
import { getTournamentBySlug, getTournamentUidAliases } from '#lib/services/tournamentService.ts';
import { withCurrentStandings } from '#lib/utils/tournamentCurrentStandings.ts';

// Reading only `url.origin` keeps this from re-running when the tab or match in the URL changes.
export const load: PageServerLoad = ({ params, url }) => {
	const tournament = getTournamentBySlug(params.slug);
	if (!tournament) error(404, m.tournament_not_found());

	return {
		tournament: withCurrentStandings(tournament),
		uidAliases: getTournamentUidAliases(tournament),
		origin: url.origin
	};
};
