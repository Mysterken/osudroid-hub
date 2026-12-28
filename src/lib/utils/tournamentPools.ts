import type {
	TournamentMappoolMap,
	TournamentMappoolRound,
	TournamentMatch
} from '#lib/models/tournament.ts';

const plain = (name: string) => name.trim().toLowerCase();

/**
 * The map a match played in a slot, from the pool it names or else the pool of its own round.
 * Without one there is no map: another round's would be wrong.
 */
export function findPoolMap(
	mappools: TournamentMappoolRound[],
	match: Pick<TournamentMatch, 'round' | 'poolRound'>,
	slot?: string
): TournamentMappoolMap | undefined {
	if (!slot) return undefined;
	const name = plain(match.poolRound ?? match.round);
	const pool = mappools.find((p) => plain(p.round) === name);
	return pool?.maps.find((map) => plain(map.slot) === plain(slot));
}

/** Sheets list their rounds either way round: the page shows the last one played first. */
export function lastRoundFirst(mappools: TournamentMappoolRound[]): TournamentMappoolRound[] {
	const isFinal = (pool?: TournamentMappoolRound) => /\bfinals?\b/i.test(pool?.round ?? '');
	return isFinal(mappools.at(-1)) && !isFinal(mappools[0]) ? mappools.toReversed() : mappools;
}
