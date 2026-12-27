import type { TournamentRankingEntry } from '#lib/models/tournament.ts';

/** The account a ranking row links to, if there is one. */
export function getRankingProfileUid(entry: TournamentRankingEntry): number | undefined {
	return entry.profileUid === undefined ? entry.uid : (entry.profileUid ?? undefined);
}
