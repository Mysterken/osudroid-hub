import { describe, expect, test } from 'vitest';
import type { Tournament } from '#lib/models/tournament.ts';
import { currentRound, pickHomeTournaments } from '#lib/utils/homeTournaments.ts';

const NOW = Date.UTC(2026, 0, 2, 10);
const player = (username: string) => ({ username });

function event(slug: string, startDate: string, over: Partial<Tournament> = {}): Tournament {
	return {
		slug,
		name: `Cup ${slug}`,
		shortName: slug,
		year: Number(startDate.slice(0, 4)),
		startDate,
		endDate: startDate,
		format: '1v1',
		status: 'completed',
		standings: ['1st', '2nd', '3rd', '4th'].map((placement, i) => ({
			placement,
			placementRank: i + 1,
			players: [player(`${slug}-${i + 1}`)]
		})),
		...over
	} as Tournament;
}

const open = (id: string, round: string, date?: string, teamA = 'One', teamB = 'Two') =>
	({ id, round, teamA, teamB, date }) as NonNullable<Tournament['matches']>[number];

const pick = (all: Tournament[]) => pickHomeTournaments(all, (t) => t.bannerUrl, NOW);

describe('pickHomeTournaments', () => {
	const past = [
		event('a', '2024-01-01'),
		event('b', '2025-01-01'),
		event('c', '2023-01-01'),
		event('d', '2022-01-01'),
		event('e', '2021-01-01')
	];

	test('features the running event and lists the last three results', () => {
		const home = pick([...past, event('now', '2025-12-01', { status: 'ongoing' })]);
		expect(home.isOngoing).toBe(true);
		expect(home.featured.map((t) => t.slug)).toEqual(['now']);
		expect(home.results.map((t) => t.slug)).toEqual(['b', 'a', 'c']);
	});

	test('features the last event with its top 3 when none is running', () => {
		const home = pick(past);
		expect(home.isOngoing).toBe(false);
		expect(home.featured.map((t) => t.slug)).toEqual(['b']);
		expect(home.featured[0].podium.map((s) => s.players[0].username)).toEqual([
			'b-1',
			'b-2',
			'b-3'
		]);
		expect(home.results.map((t) => t.slug)).toEqual(['a', 'c', 'd']);
		expect(home.nextMatches).toEqual([]);
	});

	test('keeps every member of a team in the top 3', () => {
		const standings = [
			{
				placement: '1st',
				placementRank: 1,
				teamName: 'Duo',
				players: [player('Ann'), player('Bo')]
			}
		];
		const [team] = pick([event('t', '2025-01-01', { format: '2v2', standings })]).featured;
		expect(team.podium).toHaveLength(1);
		expect(team.podium[0]).toMatchObject({ teamName: 'Duo', players: standings[0].players });
	});

	test('has nothing to show without tournaments', () => {
		expect(pick([])).toEqual({ featured: [], isOngoing: false, nextMatches: [], results: [] });
	});

	test('lists the next three matches with a time, soonest first', () => {
		const matches = [
			open('late', 'Final', '09/01/2026 12:00'),
			open('third', 'Final', '05/01/2026 12:00'),
			open('none', 'Final'),
			open('past', 'Final', '01/01/2026 12:00'),
			open('first', 'Final', '02/01/2026 12:00'),
			open('second', 'Final', '03/01/2026 12:00')
		];
		const home = pick([event('now', '2025-12-01', { status: 'ongoing', matches })]);
		expect(home.nextMatches.map(({ match }) => match.id)).toEqual(['first', 'second', 'third']);
	});
});

describe('currentRound', () => {
	test('is the first round with a named match left to play', () => {
		const matches = [
			open('1', 'Finals', undefined, 'TBD', 'TBD'),
			open('2', 'Semifinals'),
			{ ...open('3', 'Quarterfinals'), scoreA: 5, scoreB: 1, winner: 'A' as const },
			open('4', 'Quarterfinals')
		];
		expect(currentRound(event('x', '2025-01-01', { matches }))).toBe('Quarterfinals');
		expect(currentRound(event('x', '2025-01-01', { matches: matches.slice(0, 1) }))).toBe(
			undefined
		);
	});
});
