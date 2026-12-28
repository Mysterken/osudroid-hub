import { describe, expect, it } from 'vitest';
import type { Tournament, TournamentMatch, TournamentStanding } from '#lib/models/tournament.ts';
import { advanceBracket, DOUBLE_ELIMINATION_32 } from './tournamentAdvance.ts';
import { withCurrentStandings } from './tournamentCurrentStandings.ts';

type Bracket = TournamentMatch['bracket'];

const match = (
	id: string,
	round: string,
	teamA = 'TBD',
	teamB = 'TBD',
	scoreA = 0,
	scoreB = 0,
	extra: Partial<TournamentMatch> = {}
): TournamentMatch => ({
	id,
	round,
	bracket: 'upper',
	teamA,
	teamB,
	scoreA,
	scoreB,
	...extra
});

const player = (
	username: string,
	placement = 'Participant',
	placementRank = 100,
	extra: Partial<TournamentStanding> = {}
): TournamentStanding => ({ placement, placementRank, players: [{ username }], ...extra });

const event = (
	standings: TournamentStanding[],
	matches: TournamentMatch[] = [],
	extra: Partial<Tournament> = {}
) =>
	({
		slug: 'made-up-cup',
		format: '1v1',
		status: 'ongoing',
		category: 'official',
		standings,
		matches,
		...extra
	}) as Tournament;

/** What the list shows, in order: `name: label`, with `in` for those still playing. */
const list = (t: Tournament) =>
	withCurrentStandings(t).standings.map(
		(s) => `${s.teamName ?? s.players[0].username}: ${s.current?.stillIn ? 'in' : s.current?.label}`
	);
const placeOf = (t: Tournament, name: string) =>
	list(t)
		.find((row) => row.startsWith(`${name}: `))
		?.split(': ')[1];

const ROUNDS: [prefix: string, round: string, bracket: Bracket][] = [
	['RO32', 'Round of 32', 'upper'],
	['RO16', 'Round of 16', 'upper'],
	['QF', 'Quarterfinals', 'upper'],
	['SF', 'Semifinals', 'upper'],
	['F', 'Finals', 'upper'],
	['QFL', 'Losers Round 1', 'lower'],
	['CBF', 'Losers Finals', 'lower'],
	['GF', 'Grand Finals', 'grand_finals']
];

/** The bracket of ODDT 19 with made-up players: `p1` to `p32` meet two by two in the first round. */
function doubleElimination(results: Record<string, [number, number]>, before = [] as string[][]) {
	const matches = [...DOUBLE_ELIMINATION_32.keys()].map((id) => {
		const [prefix, number] = id.split('-');
		let [, round, bracket] = ROUNDS.find(([p]) => p === prefix) ?? [];
		if (prefix === 'SFL') [round, bracket] = [`Losers Round ${+number > 4 ? 3 : 2}`, 'lower'];
		if (prefix === 'FL') {
			[round, bracket] = [number === '3' ? 'Losers Semifinals' : 'Losers Round 4', 'lower'];
		}
		const names = prefix === 'RO32' ? [`p${2 * +number - 1}`, `p${2 * +number}`] : [];
		return match(id, round!, names[0], names[1], 0, 0, { bracket });
	});
	const playOffs = before.map(([a, b], i) => match(`PO-${i + 1}`, 'Play-Off', a, b, 5, 1));
	const names = new Set([...before.flat(), ...Array.from({ length: 32 }, (_, i) => `p${i + 1}`)]);

	// Play the matches in order, moving everyone on between them as the site does
	let t = event(
		[...names].map((name) => player(name)),
		[...playOffs, ...matches],
		{ slug: 'oddt-19' }
	);
	for (const [id, [scoreA, scoreB]] of Object.entries(results)) {
		t = {
			...t,
			matches: t.matches!.map((m) => (m.id === id ? { ...m, scoreA, scoreB } : m))
		};
		t = advanceBracket(t);
	}
	return t;
}

const allOf = (prefix: string, count: number, score: [number, number], first = 1) =>
	Object.fromEntries(Array.from({ length: count }, (_, i) => [`${prefix}-${first + i}`, score]));

describe('withCurrentStandings', () => {
	it('leaves finished, upcoming and unofficial events as they are', () => {
		for (const extra of [
			{ status: 'completed' },
			{ status: 'upcoming' },
			{ category: 'unofficial' }
		] as Partial<Tournament>[]) {
			const t = event([player('ann'), player('bob', 'QL', 64)], [], extra);
			expect(withCurrentStandings(t)).toBe(t);
		}
	});

	it('orders still in, knocked out, out in the qualifiers, then forfeits', () => {
		const t = event(
			[
				player('quinn', 'QL', 64),
				player('fred', 'FF', 500),
				player('ann'),
				player('bob'),
				player('cat'),
				player('dan'),
				player('eve')
			],
			[
				match('PO-1', 'Play-Off', 'dan', 'eve', 5, 2),
				match('SF-1', 'Semifinals', 'ann', 'bob', 5, 3),
				match('SF-2', 'Semifinals', 'cat', 'dan', 2, 1),
				match('F-1', 'Finals')
			]
		);
		const result = withCurrentStandings(t);
		expect(list(t)).toEqual([
			'ann: in',
			'cat: in',
			'dan: in',
			'bob: Top 4',
			'eve: Play-Off',
			'quinn: QL',
			'fred: FF'
		]);
		// Everything else on the site reads these
		expect(result.standings.map((s) => s.placementRank)).toEqual([
			100, 100, 100, 100, 100, 64, 500
		]);
		expect(t.standings[0].players[0].username).toBe('quinn');
		expect(t.standings[0]).not.toHaveProperty('current');
	});

	it('knocks out the losers of single elimination rounds only', () => {
		const before = [
			['p1', 'loser1'],
			['p3', 'loser2']
		];
		const first = doubleElimination(allOf('RO32', 16, [5, 0]), before);
		expect(list(first).filter((row) => row.endsWith(': in'))).toHaveLength(16);
		expect(
			list(first)
				.slice(16, 32)
				.every((row) => row.endsWith(': Top 32'))
		).toBe(true);
		expect(list(first).slice(32)).toEqual(['loser1: Play-Off', 'loser2: Play-Off']);

		// p3 drops to the lower bracket, with an opponent known or not
		const second = doubleElimination({ ...allOf('RO32', 16, [5, 0]), 'RO16-1': [5, 0] });
		expect(placeOf(second, 'p3')).toBe('in');
		expect(list(second).filter((row) => row.endsWith(': in'))).toHaveLength(16);
	});

	it('names the places of a whole double elimination as finished editions do', () => {
		const upper = {
			...allOf('RO32', 16, [5, 0]),
			...allOf('RO16', 8, [5, 0]),
			...allOf('QF', 4, [6, 0])
		};
		const lowerStarted = doubleElimination({ ...upper, 'QFL-1': [6, 0] });
		expect(placeOf(lowerStarted, 'p3')).toBe('in');
		expect(placeOf(lowerStarted, 'p7')).toBe('Top 16');

		const beforeFinal = {
			...upper,
			...allOf('QFL', 4, [6, 0]),
			...allOf('SFL', 4, [6, 0]),
			...allOf('SFL', 2, [6, 0], 5),
			...allOf('SF', 2, [6, 0]),
			'F-1': [7, 0] as [number, number],
			...allOf('FL', 3, [7, 0]),
			CBF: [8, 0] as [number, number]
		};
		expect(list(doubleElimination(beforeFinal)).slice(0, 4)).toEqual([
			'p1: in',
			'p17: in',
			'p9: 3rd',
			'p25: 4th'
		]);
		const over = list(doubleElimination({ ...beforeFinal, 'GF-1': [8, 5] }));
		expect(over.slice(0, 2)).toEqual(['p1: 1st', 'p17: 2nd']);
		const labels = over.map((row) => row.split(': ')[1]);
		expect(
			Object.fromEntries([...new Set(labels)].map((l) => [l, labels.filter((x) => x === l).length]))
		).toEqual({
			'1st': 1,
			'2nd': 1,
			'3rd': 1,
			'4th': 1,
			'Top 6': 2,
			'Top 8': 2,
			'Top 12': 4,
			'Top 16': 4,
			'Top 32': 16
		});
	});

	it('gives a second play-off match its due, and drops a winner the next round left out', () => {
		const t = event(
			['ann', 'bob', 'cat', 'dan', 'eve', 'fay', 'gus', 'hal', 'ivy'].map((name) => player(name)),
			[
				match('PO-1', 'Play-Off', 'ann', 'bob', 5, 3),
				match('PO-2', 'Play-Off', 'cat', 'dan', 5, 3),
				match('PO-3', 'Play-Off', 'eve', 'fay', 5, 1),
				// Both lost already, and one of them takes the place eve had won
				match('PO-4', 'Play-Off', 'bob', 'dan', 5, 4),
				match('PO-5', 'Play-Off', 'gus', 'ivy', 5, 4),
				match('SF-1', 'Semifinals', 'ann', 'cat'),
				match('SF-2', 'Semifinals', 'bob', 'gus'),
				match('F-1', 'Finals')
			],
			{
				qualifiers: ['gus', 'ann', 'cat', 'eve', 'bob', 'dan', 'fay', 'hal'].map((username, i) => ({
					username,
					rank: i + 1
				}))
			}
		);
		expect(list(t)).toEqual([
			'gus: in',
			'ann: in',
			'cat: in',
			'bob: in',
			'eve: Play-Off',
			'dan: Play-Off',
			'fay: Play-Off',
			'ivy: Play-Off',
			'hal: QL'
		]);
	});

	it('reads wins by default, and waits for unplayed and unfinished matches', () => {
		const names = ['ann', 'bob', 'cat', 'dan', 'eve', 'fay', 'gus', 'hal'];
		const matches = [
			match('QF-1', 'Quarterfinals', 'ann', 'bob', 1, 0, { resultType: 'wbd' }),
			match('QF-2', 'Quarterfinals', 'cat', 'dan'),
			match('QF-3', 'Quarterfinals', 'eve', 'fay', 4, 3),
			match('QF-4', 'Quarterfinals', 'gus', 'hal', 5, 0),
			match('SF-1', 'Semifinals', 'ann', 'TBD'),
			match('SF-2', 'Semifinals'),
			match('F-1', 'Finals')
		];
		const t = event(
			names.map((name) => player(name)),
			matches
		);
		expect(list(t)).toEqual([
			'ann: in',
			'cat: in',
			'dan: in',
			'eve: in',
			'fay: in',
			'gus: in',
			'bob: Top 8',
			'hal: Top 8'
		]);
		// No result was ever listed, but dan is in the next round
		matches[4] = match('SF-1', 'Semifinals', 'ann', 'dan');
		expect(placeOf({ ...t, matches }, 'cat')).toBe('Top 8');
	});

	it('reads the rounds in playing order, however the sheet lists them', () => {
		const t = doubleElimination({ ...allOf('RO32', 16, [5, 0]), ...allOf('RO16', 8, [5, 0]) });
		const reversed = { ...t, matches: t.matches!.toReversed() };
		expect(list(reversed)).toEqual(list(t));
	});

	it('plays the 3rd place match of a single elimination', () => {
		const names = ['ann', 'bob', 'cat', 'dan'];
		const semis = [
			match('SF-1', 'Semifinals', 'ann', 'bob', 5, 0),
			match('SF-2', 'Semifinals', 'cat', 'dan', 5, 0)
		];
		const last = (a: [number, number], b: [number, number]) => [
			match('F-1', 'Finals', 'ann', 'cat', ...a),
			match('3RD', '3rd Place Match', 'bob', 'dan', ...b, { bracket: 'lower' })
		];
		const standings = names.map((name) => player(name));
		expect(list(event(standings, [...semis, ...last([0, 0], [0, 0])]))).toEqual(
			names.map((name) => `${name}: in`)
		);
		expect(list(event(standings, [...semis, ...last([0, 0], [5, 2])]))).toEqual([
			'ann: in',
			'cat: in',
			'bob: 3rd',
			'dan: 4th'
		]);
		expect(list(event(standings, [...semis, ...last([5, 1], [5, 2])]))).toEqual([
			'ann: 1st',
			'cat: 2nd',
			'bob: 3rd',
			'dan: 4th'
		]);
	});

	it('goes by the last grand final when it is played twice', () => {
		const finals = (...scores: [number, number][]) =>
			event(
				['ann', 'bob', 'cat'].map((name) => player(name)),
				[
					match('F-1', 'Finals', 'ann', 'bob', 5, 0),
					match('LF-1', 'Losers Finals', 'bob', 'cat', 5, 0, { bracket: 'lower' }),
					...scores.map((score, i) =>
						match(`GF-${i + 1}`, 'Grand Finals', 'ann', 'bob', ...score, {
							bracket: 'grand_finals'
						})
					)
				]
			);
		expect(list(finals([2, 5], [0, 0])).slice(0, 2)).toEqual(['ann: in', 'bob: in']);
		expect(list(finals([2, 5], [5, 1])).slice(0, 2)).toEqual(['ann: 1st', 'bob: 2nd']);
	});

	it('lets a placement of the sheet win over the worked-out one', () => {
		const t = event(
			[
				player('ann'),
				player('bob', '1st', 1),
				player('cat', 'Top 4', 4),
				player('dan', 'Top 4'),
				player('eve')
			],
			[
				match('QF-1', 'Quarterfinals', 'cat', 'eve', 5, 0),
				match('SF-1', 'Semifinals', 'ann', 'cat', 5, 0),
				match('SF-2', 'Semifinals', 'bob', 'dan', 0, 5),
				match('F-1', 'Finals', 'ann', 'dan')
			]
		);
		expect(list(t)[0]).toBe('bob: 1st');
		expect(list(t)[1]).toBe('ann: in');
		expect(placeOf(t, 'cat')).toBe('Top 4');
		expect(placeOf(t, 'dan')).toBe('Top 4');

		// In a running double elimination, a listed place sits level with the same worked-out one
		const running = doubleElimination(allOf('RO32', 16, [5, 0]));
		running.standings = running.standings.map((s) =>
			s.players[0].username === 'p2' ? { ...s, placement: 'Top 32', placementRank: 32 } : s
		);
		const groups = withCurrentStandings(running).standings.map((s) => s.current!);
		expect(new Set(groups.map((g) => g.group)).size).toBe(2);
	});

	it.each(['2v2', 'country'] as const)('works with the teams of a %s event', (format) => {
		const roster = (name: string) =>
			[1, 2].map((n) => ({ uid: name.charCodeAt(0) * 10 + n, username: `${name} ${n}` }));
		const team = (teamName: string, placement = 'Participant', placementRank = 100) => ({
			...player('', placement, placementRank),
			teamName,
			players: roster(teamName)
		});
		const t = event(
			[
				team('Quails', 'QL', 64),
				team('Bears?'),
				team('Ants!'),
				team('Cats'),
				team('Dogs'),
				team('Eels')
			],
			[
				match('SF-1', 'Semifinals', 'Ants', 'Bears', 5, 2),
				// Renamed since: known by its players
				match('SF-2', 'Semifinals', 'Kittens', 'Dogs', 3, 5, { playersA: roster('Cats') }),
				match('F-1', 'Finals', 'Ants', 'Dogs')
			],
			{
				format,
				teamQualifiers: ['Dogs', 'Ants', 'Cats', 'Bears', 'Eels', 'Quails'].map((username, i) => ({
					username,
					rank: i + 1
				}))
			}
		);
		expect(list(t)).toEqual([
			'Dogs: in',
			'Ants!: in',
			'Cats: Top 4',
			'Bears?: Top 4',
			'Eels: QL',
			'Quails: QL'
		]);
	});

	it('keeps those without a match in until the bracket is drawn', () => {
		const standings = [player('hal', 'QL', 64), player('ann'), player('bob'), player('cat')];
		const qualifiers = ['ann', 'bob', 'cat', 'hal'].map((username, i) => ({
			username,
			rank: i + 1
		}));
		const inAll = ['ann: in', 'bob: in', 'cat: in', 'hal: QL'];
		const final = match('F-1', 'Finals');
		expect(list(event(standings, [], { qualifiers }))).toEqual(inAll);
		expect(list(event(standings, [final], { qualifiers }))).toEqual(inAll);
		expect(list(event(standings, [match('F-1', 'Finals', 'ann')], { qualifiers }))).toEqual(inAll);

		const drawn = [match('F-1', 'Finals', 'ann', 'bob')];
		expect(list(event(standings, drawn, { qualifiers }))[2]).toBe('cat: QL');
		// Without qualifiers, or with a name nobody listed, the sheet's own word stays
		expect(placeOf(event(standings, drawn), 'cat')).toBe('Participant');
		expect(
			placeOf(event(standings, [match('F-1', 'Finals', 'ann', 'zoe')], { qualifiers }), 'cat')
		).toBe('Participant');
	});

	it('does not knock anyone out on a group stage loss', () => {
		const group = match('G-1', 'Group Stage', 'ann', 'bob', 5, 0, { bracket: 'group' });
		const standings = ['ann', 'bob', 'cat'].map((name) => player(name));
		expect(list(event(standings, [group, match('F-1', 'Finals')]))).toEqual([
			'ann: in',
			'bob: in',
			'cat: in'
		]);
		expect(list(event(standings, [group, match('F-1', 'Finals', 'ann', 'cat')]))).toEqual([
			'ann: in',
			'cat: in',
			'bob: Group Stage'
		]);
	});

	it('orders a group by seed, else qualifier rank, else as listed', () => {
		const t = event(
			[player('zed'), player('ann'), player('bob', undefined, 100, { seed: '#2' })],
			[],
			{ qualifiers: [{ username: 'ann', rank: 1 }] }
		);
		expect(list(t)).toEqual(['ann: in', 'bob: in', 'zed: in']);
	});
});
