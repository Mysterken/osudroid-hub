import type { TournamentRankingEntry, TournamentStanding } from '#lib/models/tournament.ts';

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

/**
 * Seed order of a qualifier table. Where each group is ranked on its own, as the regions of a
 * tryout are, the groups stay together in the order listed.
 */
export function compareSeeds(entries: { rank: number; group?: string }[]) {
	const perGroup = new Set(entries.map((e) => e.rank)).size < entries.length;
	const groups = [...new Set(entries.map((e) => e.group))];
	return (a: { rank: number; group?: string }, b: { rank: number; group?: string }): number =>
		(perGroup ? groups.indexOf(a.group) - groups.indexOf(b.group) : 0) || a.rank - b.rank;
}

/** Place of a standing as a number, read from its text when the archive has no rank for it. */
export function getStandingRank(standing: TournamentStanding): number {
	if (standing.placementRank !== undefined) return standing.placementRank;
	const numMatch = standing.placement.match(/^(\d+)/);
	if (numMatch) return Number(numMatch[1]);
	const topMatch = standing.placement.match(/^Top\s+(\d+)/i);
	if (topMatch) return Number(topMatch[1]);
	return 999;
}
