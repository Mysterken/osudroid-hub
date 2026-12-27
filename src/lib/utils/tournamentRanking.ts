import type { TournamentRankingEntry } from '#lib/models/tournament.ts';

/** The account a ranking row links to, if there is one. */
export function getRankingProfileUid(entry: TournamentRankingEntry): number | undefined {
	return entry.profileUid === undefined ? entry.uid : (entry.profileUid ?? undefined);
}

const ORDINALS = new Intl.PluralRules('en', { type: 'ordinal' });

/** A ranking position written like the placements of the archived sheets, such as `13th`. */
export function ordinal(rank: number): string {
	const form = ORDINALS.select(rank);
	if (form === 'one') return `${rank}st`;
	if (form === 'two') return `${rank}nd`;
	return form === 'few' ? `${rank}rd` : `${rank}th`;
}

/** The grades of a ranking, best first, so that each group can keep one colour everywhere. */
export function getRankingGrades(ranking: TournamentRankingEntry[]): string[] {
	return [...new Set(ranking.flatMap((entry) => entry.grade ?? []))];
}
