import type { Tournament, TournamentPlayer } from '#lib/models/tournament.ts';

/** A place in a bracket that no player is known for. */
const EMPTY_PLACE = /^(tbd|tba|bye|n\/a|unknown|-+|—|\?+|(winner|loser) of .*)$/i;

type Known = { uid?: number; username: string; aliases?: string[] };

type CountedTournament = Pick<
	Tournament,
	'category' | 'format' | 'standings' | 'matches' | 'qualifiers' | 'participantCount'
>;

/**
 * Size of the field: the recorded one, else the distinct players named in the standings, matches
 * and qualifiers. Staff and team names are not players. An official event lists its whole field in
 * the standings and qualifiers, so a name that only its match sheets have, without a uid, is a
 * misspelling of one of those. An unofficial event often keeps only a podium.
 */
export function countTournamentPlayers(t: CountedTournament): number {
	if (t.participantCount !== undefined) return t.participantCount;

	// Only in 1v1 does the name of a side stand for a player
	const side = (name: string, uid?: number, players?: TournamentPlayer[]): Known[] => {
		if (players?.length) return players;
		return t.format === '1v1' ? [{ username: name, uid }] : [];
	};
	const named = (players: Known[]) => players.filter((p) => !EMPTY_PLACE.test(p.username.trim()));
	const listed = named([...t.standings.flatMap((s) => s.players), ...(t.qualifiers ?? [])]);
	const listedNames = new Set(listed.map((p) => p.username.trim().toLowerCase()));
	const played = named(
		(t.matches ?? []).flatMap((match) => [
			...side(match.teamA, match.uidA, match.playersA),
			...side(match.teamB, match.uidB, match.playersB)
		])
	).filter(
		(p) => t.category === 'unofficial' || p.uid || listedNames.has(p.username.trim().toLowerCase())
	);
	const known = [...listed, ...played];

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
