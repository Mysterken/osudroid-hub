import type { PageServerLoad } from './$types';
import { getTournamentBySlug } from '#lib/services/tournamentService.ts';

export const load: PageServerLoad = ({ params }) => {
	return {
		tournament: getTournamentBySlug(params.slug)
	};
};
