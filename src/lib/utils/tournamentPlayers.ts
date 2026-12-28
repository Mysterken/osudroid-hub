import type { Tournament, TournamentPlayer } from '#lib/models/tournament.ts';

/** A place in a bracket that no player is known for. */
export const EMPTY_PLACE = /^(tbd|tba|bye|n\/a|unknown|-+|—|\?+|(winner|loser) of .*)$/i;

type Known = { uid?: number; username: string; aliases?: string[] };

type CountedTournament = Pick<
	Tournament,
	'category' | 'format' | 'standings' | 'matches' | 'qualifiers' | 'participantCount'
>;

/**
 * Size of the field: the recorded one, else the distinct players known. The standings of an official
 * event list its whole field, and other names in its qualifiers or match sheets cannot be told apart
 * from a second name of one of those. An unofficial event often keeps only a podium, so its
 * standings, matches and qualifiers are read together. Staff and team names are not players.
 */
export function countTournamentPlayers(t: CountedTournament): number {
	if (t.participantCount !== undefined) return t.participantCount;

	// Only in 1v1 does the name of a side stand for a player
	const side = (name: string, uid?: number, players?: TournamentPlayer[]): Known[] => {
		if (players?.length) return players;
		return t.format === '1v1' ? [{ username: name, uid }] : [];
	};
	const standing: Known[] = t.standings.flatMap((s) => s.players);
	const all: Known[] =
		t.category !== 'unofficial' && standing.length
			? standing
			: [
					...standing,
					...(t.matches ?? []).flatMap((match) => [
						...side(match.teamA, match.uidA, match.playersA),
						...side(match.teamB, match.uidB, match.playersB)
					]),
					...(t.qualifiers ?? [])
				];
	const known: Known[] = all.filter((p) => !EMPTY_PLACE.test(p.username.trim()));

	const uidByName = new Map<string, number>();
	for (const p of known) {
		if (!p.uid) continue;
		for (const name of [p.username, ...(p.aliases ?? [])]) {
			uidByName.set(name.trim().toLowerCase(), p.uid);
		}
	}

	return new Set(
		known.map((p) => {
			const name = p.username.trim().toLowerCase();
			return p.uid ?? uidByName.get(name) ?? name;
		})
	).size;
}
