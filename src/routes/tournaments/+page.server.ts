import type { PageServerLoad } from './$types';
import { listTournaments } from '#lib/services/tournamentService.ts';

export const load: PageServerLoad = ({ url }) => {
	return {
		...listTournaments(),
		origin: url.origin
	};
};
