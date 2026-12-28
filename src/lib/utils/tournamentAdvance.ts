import type { Tournament, TournamentMatch } from '#lib/models/tournament.ts';
import { getMatchWinner } from '#lib/utils/tournamentFlags.ts';

export type Side = 'A' | 'B';
type Feeder = readonly [take: 'winner' | 'loser', matchId: string];

interface Slot {
	/** Maps a player needs to take the match. */
	target: number;
	feeders?: readonly [Feeder, Feeder];
}

const winnerOf = (id: string): Feeder => ['winner', id];
const loserOf = (id: string): Feeder => ['loser', id];

/** `count` matches fed two by two from an earlier round, in order. */
function pairs(
	prefix: string,
	count: number,
	from: string,
	take: (id: string) => Feeder,
	target: number,
	first = 1
): Array<[string, Slot]> {
	return Array.from({ length: count }, (_, i) => [
		`${prefix}-${first + i}`,
		{ target, feeders: [take(`${from}-${2 * i + 1}`), take(`${from}-${2 * i + 2}`)] }
	]);
}

/**
 * Round of 32, then double elimination from the Round of 16. The feeders and map targets are those
 * of the formulas in the ODDT 19 sheet's Bracket tab, which ODDT 14 to 17 also followed. The sheet
 * has no formula for Round of 32 to Round of 16 or for the first losers round: both take matches
 * two by two, as every edition since ODDT 14 did. Who leaves the play-offs for which Round of 32
 * match is a seeding choice, so nothing feeds the Round of 32.
 */
export const DOUBLE_ELIMINATION_32: ReadonlyMap<string, Slot> = new Map<string, Slot>([
	...Array.from({ length: 16 }, (_, i): [string, Slot] => [`RO32-${i + 1}`, { target: 5 }]),
	...pairs('RO16', 8, 'RO32', winnerOf, 5),
	...pairs('QF', 4, 'RO16', winnerOf, 6),
	...pairs('QFL', 4, 'RO16', loserOf, 6),
	...pairs('SF', 2, 'QF', winnerOf, 6),
	// Losers of the quarterfinals cross over, the last one first
	...[1, 2, 3, 4].map((n): [string, Slot] => [
		`SFL-${n}`,
		{ target: 6, feeders: [loserOf(`QF-${5 - n}`), winnerOf(`QFL-${n}`)] }
	]),
	...pairs('SFL', 2, 'SFL', winnerOf, 6, 5),
	['F-1', { target: 7, feeders: [winnerOf('SF-1'), winnerOf('SF-2')] }],
	['FL-1', { target: 7, feeders: [loserOf('SF-1'), winnerOf('SFL-5')] }],
	['FL-2', { target: 7, feeders: [loserOf('SF-2'), winnerOf('SFL-6')] }],
	['FL-3', { target: 7, feeders: [winnerOf('FL-1'), winnerOf('FL-2')] }],
	['CBF', { target: 8, feeders: [loserOf('F-1'), winnerOf('FL-3')] }],
	['GF-1', { target: 8, feeders: [winnerOf('F-1'), winnerOf('CBF')] }]
]);

/** Only tournaments whose bracket is known. Others are shown exactly as listed. */
const BRACKETS: Record<string, ReadonlyMap<string, Slot>> = {
	'oddt-19': DOUBLE_ELIMINATION_32
};

/** Maps needed to take a match, when the bracket of the tournament is known. */
export const knownTarget = (slug: string, match: TournamentMatch): number | undefined =>
	BRACKETS[slug]?.get(matchKey(match.id))?.target;

const matchKey = (id = '') =>
	id
		.trim()
		.toUpperCase()
		.replace(/^([A-Z0-9]+?-)0+(\d+)$/, '$1$2');

const isOpen = (name: string) => name.trim().toUpperCase() === 'TBD';

/** The winning side of a match that is over, so that a match being played moves nobody. */
export function finishedWinner(match: TournamentMatch, target: number): Side | undefined {
	const decided =
		match.winner !== undefined ||
		(match.resultType !== undefined && match.resultType !== 'normal') ||
		Math.max(match.scoreA, match.scoreB) >= target;
	return decided ? getMatchWinner(match) : undefined;
}

export function sideOf(match: TournamentMatch, side: Side) {
	return side === 'A'
		? { name: match.teamA, uid: match.uidA, players: match.playersA, country: match.countryA }
		: { name: match.teamB, uid: match.uidB, players: match.playersB, country: match.countryB };
}

export type Entrant = ReturnType<typeof sideOf>;

export const sameEntrant = (a: Entrant, b: Entrant) =>
	a.uid && b.uid ? a.uid === b.uid : a.name.trim().toLowerCase() === b.name.trim().toLowerCase();

function fill(match: TournamentMatch, side: Side, from: Entrant): TournamentMatch {
	const values = {
		[`team${side}`]: from.name,
		...(from.uid ? { [`uid${side}`]: from.uid } : {}),
		...(from.players ? { [`players${side}`]: from.players } : {}),
		...(from.country ? { [`country${side}`]: from.country } : {})
	};
	return { ...match, ...values };
}

/**
 * Put the winners and losers of finished matches into the slots they lead to. Only TBD slots are
 * filled; nothing listed is replaced, and no score or result is added.
 */
export function advanceBracket(
	tournament: Tournament,
	bracket: ReadonlyMap<string, Slot> | undefined = BRACKETS[tournament.slug]
): Tournament {
	if (!bracket) return tournament;

	const matches = new Map((tournament.matches ?? []).map((m) => [matchKey(m.id), m]));

	const outcome = ([take, id]: Feeder): Entrant | undefined => {
		const source = matches.get(id);
		const slot = bracket.get(id);
		if (!source || !slot) return undefined;
		const winner = finishedWinner(source, slot.target);
		if (!winner) return undefined;
		const entrant = sideOf(source, take === 'winner' ? winner : winner === 'A' ? 'B' : 'A');
		return isOpen(entrant.name) ? undefined : entrant;
	};

	/** Which of the two feeders a listed player came from. */
	const originOf = (listed: Entrant, feeders: readonly [Feeder, Feeder]): Feeder | undefined =>
		feeders.find((f) => {
			const entrant = outcome(f);
			return entrant && sameEntrant(entrant, listed);
		}) ??
		feeders.find(([, id]) => {
			const source = matches.get(id);
			return source && (['A', 'B'] as const).some((s) => sameEntrant(sideOf(source, s), listed));
		});

	// The map is in playing order, so a slot is read after the ones that feed it
	for (const [id, { feeders }] of bracket) {
		const match = matches.get(id);
		if (!match || !feeders) continue;
		let next = match;
		for (const [index, side] of (['A', 'B'] as const).entries()) {
			if (!isOpen(sideOf(match, side).name)) continue;
			const other = sideOf(match, side === 'A' ? 'B' : 'A');
			let feeder: Feeder | undefined = feeders[index];
			if (!isOpen(other.name)) {
				// The sheet listed one player, maybe on the other side of what the formulas say
				const origin = originOf(other, feeders);
				feeder = origin && feeders.find((f) => f !== origin);
			}
			const entrant = feeder && outcome(feeder);
			if (entrant) next = fill(next, side, entrant);
		}
		matches.set(id, next);
	}

	return {
		...tournament,
		matches: (tournament.matches ?? []).map((m) => matches.get(matchKey(m.id)) ?? m)
	};
}
