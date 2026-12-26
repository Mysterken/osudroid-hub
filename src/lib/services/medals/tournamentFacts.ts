import {
	getPlayerTournamentHistory,
	getTournamentBySlug,
	listTournaments
} from '#lib/services/tournamentService.ts';
import type { TournamentFact } from './evaluate.ts';

const toUnix = (date: string) => Math.floor(Date.parse(date) / 1000) || 0;

/** osu!droid gives S or SS only to a play without a miss, so the rank says it when nothing else does. */
const NO_MISS_RANKS = new Set(['S', 'SH', 'X', 'XH', 'SS']);

const missesOf = ({ miss, rank }: { miss?: number; rank?: string }) =>
	miss ?? (rank && NO_MISS_RANKS.has(rank) ? 0 : undefined);

/**
 * What a player did in official tournaments. Unofficial ones are ignored, since anyone can add
 * one. Read from the local files each time, so nothing about tournaments is stored as a medal.
 */
export function getTournamentFacts(uid: number): TournamentFact[] {
	const official = new Map(
		listTournaments({ category: 'official' }).tournaments.map((t) => [
			t.slug,
			toUnix(t.endDate ?? t.startDate)
		])
	);

	const facts: TournamentFact[] = getPlayerTournamentHistory(uid).flatMap((entry) => {
		const date = official.get(entry.slug);
		return date === undefined
			? []
			: [{ slug: entry.slug, date, kind: entry.kind, placementRank: entry.placementRank }];
	});

	for (const [slug, date] of official) {
		const tournament = getTournamentBySlug(slug);
		if (!tournament) continue;
		if (tournament.qualifiers?.some((q) => q.uid === uid)) {
			facts.push({ slug, date, kind: 'qualifier' });
		}
		for (const match of tournament.matches ?? []) {
			const inQualifiers = match.bracket === 'qualifiers' || /qualifier/i.test(match.round);
			for (const map of match.maps ?? []) {
				for (const score of [...(map.playerScoresA ?? []), ...(map.playerScoresB ?? [])]) {
					if (score.uid !== uid) continue;
					facts.push({ slug, date, kind: 'match', miss: missesOf(score), inQualifiers });
				}
			}
		}
	}

	return facts;
}
