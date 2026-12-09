import type { PageServerLoad } from './$types';
import { listTournaments } from '#lib/services/tournamentService.ts';

export const load: PageServerLoad = () => {
	return listTournaments();
};
