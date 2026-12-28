import type { Tournament, TournamentMatch, TournamentStanding } from '#lib/models/tournament.ts';
import {
	finishedWinner,
	sameEntrant as isSame,
	knownTarget,
	sideOf,
	type Entrant,
	type Side
} from '#lib/utils/tournamentAdvance.ts';
import { EMPTY_PLACE } from '#lib/utils/tournamentPlayers.ts';
import { compareSeeds, getStandingRank, ordinal } from '#lib/utils/tournamentRanking.ts';
import { sortRoundNames } from '#lib/utils/tournamentRounds.ts';

/** Where an entrant of a running tournament is now. Display only: placements stay as listed. */
export interface CurrentPlace {
	/** Position of the group in the list. Entrants of a group are level. */
	group: number;
	stillIn: boolean;
	/** Not set for those still in. */
	label?: string;
	/** Final place, for the badge colour. */
	place: number;
}

export type CurrentStanding = TournamentStanding & { current?: CurrentPlace };

interface Round {
	stage: 'upper' | 'lower' | 'final';
	matches: TournamentMatch[];
	/** Maps needed to win, for the matches that do not say who won. */
	target: number;
	/** Losers play on: in the lower bracket, or for the 3rd place. */
	losersPlayOn: boolean;
	/** The lowest place of those who go out here. */
	place: number;
	label: string;
}

type Outcome = 'won' | 'lost' | 'open';

const SIDES = ['A', 'B'] as const;
/** Team names are not always typed the same in the standings and in the matches. */
const normalize = (name = '') =>
	name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') || name.trim().toLowerCase();
const otherSide = (side: Side): Side => (side === 'A' ? 'B' : 'A');
const isEmpty = (side: Pick<Entrant, 'name'>) => EMPTY_PLACE.test(side.name.trim());
const isAwaited = (side: Entrant) => isEmpty(side) && normalize(side.name) !== 'bye';
const isKnockout = (match: TournamentMatch) =>
	match.bracket !== 'group' && match.bracket !== 'qualifiers';
const sidesOf = (matches: TournamentMatch[]) =>
	matches.flatMap((match) => SIDES.map((side) => sideOf(match, side)));

const stageOf = ({ bracket }: TournamentMatch): Round['stage'] =>
	bracket === 'grand_finals' ? 'final' : bracket === 'lower' ? 'lower' : 'upper';

function roundsOf(matches: TournamentMatch[], stage: Round['stage']): Round[] {
	const byName = new Map<string, TournamentMatch[]>();
	for (const match of matches) {
		if (!isKnockout(match) || stageOf(match) !== stage) continue;
		byName.set(match.round, [...(byName.get(match.round) ?? []), match]);
	}
	return [...byName]
		.sort(([a], [b]) => sortRoundNames(a, b))
		.map(([label, list]) => ({
			stage,
			matches: list,
			target: 1,
			losersPlayOn: false,
			place: 2 * list.length,
			label
		}));
}

/** The knockout rounds in playing order, with what going out in each of them means. */
function readRounds({ slug, matches = [] }: Tournament): Round[] {
	const upper = roundsOf(matches, 'upper');
	const lower = roundsOf(matches, 'lower');
	const final = roundsOf(matches, 'final');
	const doubleElimination = final.length > 0;

	// The lower bracket opens with the losers of the round with two matches for each of its own.
	// Without a grand final, it is only the match for the 3rd place.
	const opening = lower.length
		? upper.findLastIndex((r) => r.matches.length >= 2 * lower[0].matches.length)
		: -1;
	if (opening !== -1) {
		const end = doubleElimination ? upper.length : opening + 1;
		for (const round of upper.slice(opening, end)) round.losersPlayOn = true;
	}

	// Most maps won so far, since matches do not get shorter from one round to the next
	const known = matches.flatMap((match) => knownTarget(slug, match) ?? []);
	const setTargets = (rounds: Round[], from: number) => {
		let target = from;
		for (const round of rounds) {
			for (const { scoreA, scoreB, resultType = 'normal' } of round.matches) {
				if (resultType === 'normal') target = Math.max(target, scoreA, scoreB);
			}
			round.target = target;
		}
		return target;
	};
	const last = setTargets(upper, known.length ? Math.min(...known) : 1);
	setTargets(lower, upper[opening]?.target ?? 1);
	setTargets(final, last);

	const rounds = doubleElimination
		? [...upper, ...lower, ...final]
		: [...upper.slice(0, opening + 1), ...lower, ...upper.slice(opening + 1)];

	let place = 1;
	for (const round of rounds.toReversed()) {
		if (round.losersPlayOn) continue;
		// Both sides are done after the match for the 3rd place
		const leaving = round.stage === 'lower' && !doubleElimination ? 2 : 1;
		place += round.stage === 'final' ? 1 : leaving * round.matches.length;
		round.place = place;
	}

	// Places are named as in the finished editions, but only where the bracket adds up to them:
	// not before seeded players join, nor when a round is missing
	const lowerAddsUp =
		lower[0]?.place === 2 * (upper[opening]?.matches.length ?? 0) &&
		lower.every((r, i) => i === 0 || r.matches.length <= lower[i - 1].matches.length);
	for (const round of rounds) {
		const addsUp =
			round.stage === 'final' ||
			(round.stage === 'lower' ? lowerAddsUp : round.place === 2 * round.matches.length);
		if (round.losersPlayOn || !addsUp) continue;
		round.label =
			round.matches.length === 1 || round.stage === 'final'
				? ordinal(round.place)
				: `Top ${round.place}`;
	}
	return rounds;
}

function isEntrant(
	standing: TournamentStanding,
	side: Pick<Entrant, 'name'> & Partial<Entrant>
): boolean {
	if (isEmpty(side)) return false;
	const team = normalize(standing.teamName);
	if (team && team === normalize(side.name)) return true;
	const listed = side.players?.length ? side.players : [{ uid: side.uid, username: side.name }];
	return standing.players.some((player) =>
		listed.some((p) =>
			p.uid && player.uid
				? p.uid === player.uid
				: normalize(p.username) === normalize(player.username)
		)
	);
}

/** Whether some place of the bracket is neither named nor filled by an earlier round. */
function awaitsEntrants(rounds: Round[]): boolean {
	let fed = 0;
	for (const { matches } of rounds.filter((r) => r.stage === 'upper')) {
		if (sidesOf(matches).filter(isAwaited).length > fed) return true;
		fed = Math.max(fed, matches.length);
	}
	return false;
}

function outcomeOf(round: Round, match: TournamentMatch, side: Side): Outcome {
	const winner = finishedWinner(match, round.target);
	if (!winner) return 'open';
	return winner === side ? 'won' : 'lost';
}

/** How the last round an entrant played ended for them: a second match can make up for a loss. */
function lastOutcome(standing: TournamentStanding, rounds: Round[], index: number): Outcome {
	const round = rounds[index];
	if (round.stage === 'final') {
		// A grand final can be played twice, and only the last one counts
		if (round.matches.some((match) => !finishedWinner(match, round.target))) return 'open';
		const last = round.matches
			.toSorted((a, b) => (a.id ?? '').localeCompare(b.id ?? '', 'en', { numeric: true }))
			.at(-1)!;
		return isEntrant(standing, sideOf(last, finishedWinner(last, round.target)!)) ? 'won' : 'lost';
	}
	const outcomes = round.matches.flatMap((match) =>
		SIDES.filter((side) => isEntrant(standing, sideOf(match, side))).map((side) => {
			const outcome = outcomeOf(round, match, side);
			if (outcome !== 'open') return outcome;
			// Nothing says who won, but the opponent may have moved on
			const opponent = sideOf(match, otherSide(side));
			const next = isEmpty(opponent)
				? undefined
				: rounds.slice(index + 1).find((r) => sidesOf(r.matches).some((s) => isSame(s, opponent)));
			if (!next) return outcome;
			return round.stage === 'upper' && next.stage === 'lower' ? 'won' : 'lost';
		})
	);
	return outcomes.includes('open') ? 'open' : outcomes.includes('won') ? 'won' : 'lost';
}

/** A later round is fully named and has others with the same outcome, but not this entrant. */
function isPassedOver(rounds: Round[], index: number, outcome: Outcome): boolean {
	const round = rounds[index];
	const others = round.matches.flatMap((match) =>
		SIDES.filter((side) => outcome === 'open' || outcomeOf(round, match, side) === outcome).map(
			(side) => sideOf(match, side)
		)
	);
	return rounds.slice(index + 1).some(({ matches }) => {
		const named = sidesOf(matches);
		return (
			!named.some(isEmpty) && named.some((side) => others.some((other) => isSame(side, other)))
		);
	});
}

const STILL_IN = { stillIn: true, place: 0 };
type Result = Omit<CurrentPlace, 'group'>;

function resultFromRounds(standing: TournamentStanding, rounds: Round[]): Result | 'no match' {
	const index = rounds.findLastIndex((r) =>
		sidesOf(r.matches).some((side) => isEntrant(standing, side))
	);
	if (index === -1) return 'no match';
	const round = rounds[index];
	const outcome = lastOutcome(standing, rounds, index);
	const out = { stillIn: false, label: round.label, place: round.place };

	const forThird = round.stage === 'lower' && !rounds.some((r) => r.stage === 'final');
	if (forThird && outcome === 'won') return { stillIn: false, label: ordinal(3), place: 3 };
	const isLast =
		index === rounds.length - 1 &&
		(round.stage === 'final' || (round.matches.length === 1 && rounds.length > 1));
	if (isLast && outcome === 'won') return { stillIn: false, label: ordinal(1), place: 1 };

	if (outcome === 'lost' && !round.losersPlayOn) return out;
	return isPassedOver(rounds, index, outcome) ? out : STILL_IN;
}

/** What the sheets write for someone who has no result yet, whatever its rank. */
const isUnplaced = ({ placement }: TournamentStanding) =>
	/^(p'?|participant|participated|q|qualified)$/i.test(placement.trim());
const isOutInQualifiers = ({ placement }: TournamentStanding) =>
	/^(ql|qualify|qualifiers?|unqualified)$/i.test(placement.trim());
const FORFEIT_RANK = 500;

const GROUP = { placedAhead: 0, stillIn: 1000, out: 2000, qualifiers: 3000, forfeit: 4000 };

function seedNumber(standing: TournamentStanding): number | undefined {
	const digits = standing.seed?.replace(/\D/g, '');
	return digits ? Number(digits) : undefined;
}

/** Whether the standings of an event are to be shown as they are now, rather than as final. */
export const hasCurrentStandings = (t: Pick<Tournament, 'status' | 'category'>): boolean =>
	t.status === 'ongoing' && t.category !== 'unofficial';

/**
 * Order the standings of a running tournament by who is still in, then by how far the others got,
 * worked out from its matches. A placement the sheet gives wins over the worked-out one. Within a
 * group: by seed number, else qualifier rank, else as listed.
 */
export function withCurrentStandings(
	tournament: Tournament
): Omit<Tournament, 'standings'> & { standings: CurrentStanding[] } {
	if (!hasCurrentStandings(tournament)) return tournament;

	const { standings, matches = [] } = tournament;
	const rounds = readRounds(tournament);
	const groupStage = matches.filter((match) => !isKnockout(match));
	const drawPending =
		awaitsEntrants(rounds) || rounds.every((r) => sidesOf(r.matches).every(isEmpty));

	// A name in the bracket that is in no standing may be one of those without a match
	const everyoneListed = sidesOf(rounds.flatMap((r) => r.matches)).every(
		(side) => isEmpty(side) || standings.some((standing) => isEntrant(standing, side))
	);

	const team = tournament.teamQualifiers ?? [];
	const single = tournament.qualifiers ?? [];
	const qualifierRank = (standing: TournamentStanding) => {
		for (const list of [team, single]) {
			const rank = list
				.toSorted(compareSeeds(list))
				.findIndex((q) => isEntrant(standing, { name: q.username, uid: q.uid }));
			if (rank !== -1) return rank + 1;
		}
		return undefined;
	};

	const placedRanks = standings
		.filter((s) => !isUnplaced(s) && !isOutInQualifiers(s) && getStandingRank(s) < FORFEIT_RANK)
		.map(getStandingRank);

	const currentOf = (standing: TournamentStanding, qualified: boolean): CurrentPlace => {
		const place = getStandingRank(standing);
		const listed = { stillIn: false, label: standing.placement, place };
		if (isOutInQualifiers(standing)) return { ...listed, group: GROUP.qualifiers };
		if (!isUnplaced(standing)) {
			if (place >= FORFEIT_RANK) return { ...listed, group: GROUP.forfeit };
			// Nobody still in can take a place that is filled along with every one above it
			const ahead = placedRanks.filter((r) => r <= place).length >= place;
			return { ...listed, group: (ahead ? GROUP.placedAhead : GROUP.out) + place };
		}

		const result = resultFromRounds(standing, rounds);
		if (result !== 'no match') {
			if (result.stillIn) return { ...result, group: GROUP.stillIn };
			const base = result.place === 1 ? GROUP.placedAhead : GROUP.out;
			return { ...result, group: base + result.place };
		}
		if (drawPending) return { ...STILL_IN, group: GROUP.stillIn };
		const pool = groupStage.find((match) =>
			SIDES.some((side) => isEntrant(standing, sideOf(match, side)))
		);
		if (pool) {
			return { stillIn: false, label: pool.round, place: 999, group: GROUP.out + 999 };
		}
		// The sheet has not marked them yet, but the bracket is drawn without them
		if (qualified && everyoneListed) {
			return { stillIn: false, label: 'QL', place: 999, group: GROUP.qualifiers };
		}
		return { ...listed, group: GROUP.qualifiers + 1 };
	};

	const rows = standings.map((standing) => {
		const rank = qualifierRank(standing);
		return {
			standing: { ...standing, current: currentOf(standing, rank !== undefined) },
			seed: seedNumber(standing) ?? rank ?? Number.MAX_SAFE_INTEGER
		};
	});
	rows.sort((a, b) => a.standing.current.group - b.standing.current.group || a.seed - b.seed);
	return { ...tournament, standings: rows.map((row) => row.standing) };
}
