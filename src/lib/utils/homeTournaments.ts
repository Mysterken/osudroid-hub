import type {
	Tournament,
	TournamentFormat,
	TournamentMatch,
	TournamentStanding,
	TournamentStatus
} from '#lib/models/tournament.ts';
import { byNewestEvent } from '#lib/utils/eventDate.ts';
import { isScheduled, matchStart } from '#lib/utils/matchTime.ts';
import { finishedWinner, knownTarget } from '#lib/utils/tournamentAdvance.ts';
import { countTournamentPlayers, EMPTY_PLACE } from '#lib/utils/tournamentPlayers.ts';
import { getStandingRank } from '#lib/utils/tournamentRanking.ts';
import { sortRoundNames } from '#lib/utils/tournamentRounds.ts';

const NEXT_MATCHES = 3;
const RESULTS = 3;

type Standing = Pick<
	TournamentStanding,
	'placement' | 'placementRank' | 'teamName' | 'country' | 'countryCode' | 'players'
>;

export interface HomeTournament {
	slug: string;
	name: string;
	format: TournamentFormat;
	status: TournamentStatus;
	endDate?: string;
	bannerUrl?: string;
	accentColor?: string;
	playerCount: number;
	mapCount: number;
	/** The first round with a match left to play, for a running event. */
	round?: string;
	/** Its top 3, best first. */
	podium: Standing[];
}

export interface HomeMatch {
	slug: string;
	format: TournamentFormat;
	match: Pick<
		TournamentMatch,
		'id' | 'teamA' | 'teamB' | 'playersA' | 'playersB' | 'countryA' | 'countryB'
	>;
	start: number;
}

export interface HomeTournaments {
	/** The running events, or the last one to end when there is none. */
	featured: HomeTournament[];
	isOngoing: boolean;
	nextMatches: HomeMatch[];
	/** Finished events with a known winner, newest first, without the featured one. */
	results: HomeTournament[];
}

/** Only `TBD` against `TBD` says nothing about a round being played. */
const isDrawn = ({ teamA, teamB }: TournamentMatch) =>
	!EMPTY_PLACE.test(teamA.trim()) || !EMPTY_PLACE.test(teamB.trim());

export function currentRound({ slug, matches = [] }: Tournament): string | undefined {
	const open = matches.filter(
		(match) => isDrawn(match) && !finishedWinner(match, knownTarget(slug, match) ?? 1)
	);
	return open.map((match) => match.round).sort(sortRoundNames)[0];
}

export function pickHomeTournaments(
	tournaments: Tournament[],
	bannerOf: (tournament: Tournament) => string | undefined,
	now: number
): HomeTournaments {
	const toCard = (t: Tournament): HomeTournament => ({
		slug: t.slug,
		name: t.name,
		format: t.format,
		status: t.status,
		endDate: t.endDate,
		bannerUrl: bannerOf(t),
		accentColor: t.accentColor,
		playerCount: countTournamentPlayers(t),
		mapCount: (t.mappools ?? []).reduce((sum, { maps }) => sum + maps.length, 0),
		round: t.status === 'ongoing' ? currentRound(t) : undefined,
		podium: t.standings
			.filter((standing) => getStandingRank(standing) <= 3)
			.sort((a, b) => getStandingRank(a) - getStandingRank(b))
			.slice(0, 3)
			.map(({ placement, placementRank, teamName, country, countryCode, players }) => ({
				placement,
				placementRank,
				teamName,
				country,
				countryCode,
				players
			}))
	});

	const newest = [...tournaments].sort(byNewestEvent);
	const ongoing = newest.filter((t) => t.status === 'ongoing');
	const completed = newest.filter((t) => t.status === 'completed');
	const featured = ongoing.length ? ongoing : completed.slice(0, 1);

	const nextMatches = ongoing
		.flatMap(({ slug, format, matches = [] }) =>
			matches
				.filter((match) => isScheduled(match, now))
				.map(({ id, teamA, teamB, playersA, playersB, countryA, countryB, ...rest }) => ({
					slug,
					format,
					match: { id, teamA, teamB, playersA, playersB, countryA, countryB },
					start: matchStart(rest)!
				}))
		)
		.sort((a, b) => a.start - b.start)
		.slice(0, NEXT_MATCHES);

	return {
		featured: featured.map(toCard),
		isOngoing: ongoing.length > 0,
		nextMatches,
		results: completed
			.filter((t) => !featured.includes(t) && t.standings.some((s) => getStandingRank(s) === 1))
			.slice(0, RESULTS)
			.map(toCard)
	};
}
