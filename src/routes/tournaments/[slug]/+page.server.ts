import type { PageServerLoad } from './$types';
import { getTournamentBySlug, getTournamentUidAliases } from '#lib/services/tournamentService.ts';

export const load: PageServerLoad = ({ params, url }) => {
	const tournament = getTournamentBySlug(params.slug);
	const matchParam = url.searchParams.get('match')?.trim() ?? '';
	const initialMatch =
		matchParam && tournament
			? ((tournament.matches ?? []).find((m) => m.id?.toLowerCase() === matchParam.toLowerCase()) ??
				null)
			: null;

	return {
		tournament,
		initialMatch,
		uidAliases: tournament ? getTournamentUidAliases(tournament) : {},
		origin: url.origin
	};
};
