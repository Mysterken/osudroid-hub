import { describe, expect, it } from 'vitest';
import type { Tournament, TournamentMatch } from '#lib/models/tournament.ts';
import { advanceBracket, DOUBLE_ELIMINATION_32 } from './tournamentAdvance.ts';

const open = (id: string): TournamentMatch => ({
	id,
	round: 'Any',
	teamA: 'TBD',
	teamB: 'TBD',
	scoreA: 0,
	scoreB: 0
});

const uidOf = (name: string) => [...name].reduce((n, c) => n * 31 + c.charCodeAt(0), 7) % 100000;

const played = (
	id: string,
	teamA: string,
	teamB: string,
	scoreA: number,
	scoreB: number,
	extra: Partial<TournamentMatch> = {}
): TournamentMatch => ({
	...open(id),
	teamA,
	teamB,
	uidA: uidOf(teamA),
	uidB: uidOf(teamB),
	countryA: 'FR',
	countryB: 'BR',
	playersA: [{ uid: uidOf(teamA), username: teamA, countryCode: 'FR' }],
	playersB: [{ uid: uidOf(teamB), username: teamB, countryCode: 'BR' }],
	scoreA,
	scoreB,
	...extra
});

function run(matches: TournamentMatch[], slug = 'oddt-19') {
	const listed = new Map(matches.map((m) => [m.id, m]));
	const all = [...DOUBLE_ELIMINATION_32.keys()].map((id) => listed.get(id) ?? open(id));
	const result = advanceBracket({ slug, matches: all } as Tournament).matches!;
	const byId = new Map(result.map((m) => [m.id!, m]));
	return { all, result, get: (id: string) => byId.get(id)! };
}

const sides = (m: TournamentMatch) => [m.teamA, m.teamB];

describe('advanceBracket', () => {
	it('moves winners on with their id, flag and players, without a score', () => {
		const { get } = run([
			played('RO32-3', 'ann', 'bob', 5, 0),
			played('RO32-4', 'cat', 'dan', 2, 5)
		]);
		expect(get('RO16-2')).toMatchObject({
			teamA: 'ann',
			uidA: uidOf('ann'),
			countryA: 'FR',
			playersA: [{ username: 'ann' }],
			teamB: 'dan',
			uidB: uidOf('dan'),
			countryB: 'BR',
			playersB: [{ username: 'dan' }],
			scoreA: 0,
			scoreB: 0
		});
		expect(get('RO16-2').maps).toBeUndefined();
	});

	it('takes a win by default, and moves nobody from an unfinished or tied match', () => {
		const { get } = run([
			played('RO32-1', 'ann', 'bob', 1, 0, { resultType: 'wbd' }),
			played('RO32-2', 'cat', 'dan', 4, 3),
			played('RO32-3', 'eve', 'fay', 4, 4),
			played('RO32-4', 'gus', 'hal', 0, 0)
		]);
		expect(sides(get('RO16-1'))).toEqual(['ann', 'TBD']);
		expect(sides(get('RO16-2'))).toEqual(['TBD', 'TBD']);
	});

	it('sends losers to the lower bracket, crossing over from the quarterfinals', () => {
		const { get } = run([
			played('RO16-1', 'ann', 'bob', 5, 1),
			played('RO16-2', 'cat', 'dan', 5, 1),
			played('QF-4', 'eve', 'fay', 6, 2),
			played('QFL-1', 'bob', 'dan', 6, 4)
		]);
		expect(sides(get('QF-1'))).toEqual(['ann', 'cat']);
		expect(sides(get('QFL-1'))).toEqual(['bob', 'dan']);
		expect(sides(get('SFL-1'))).toEqual(['fay', 'bob']);
		expect(sides(get('SF-2'))).toEqual(['TBD', 'eve']);
	});

	it('follows the finals down to the grand final', () => {
		const { get } = run([
			played('F-1', 'ann', 'bob', 7, 3),
			played('FL-3', 'cat', 'dan', 7, 3),
			played('CBF', 'bob', 'cat', 8, 6)
		]);
		expect(sides(get('CBF'))).toEqual(['bob', 'cat']);
		expect(sides(get('GF-1'))).toEqual(['ann', 'bob']);
	});

	it('keeps a listed player and fills the other side from the other match', () => {
		const feeders = [played('RO32-1', 'ann', 'bob', 5, 0), played('RO32-2', 'cat', 'dan', 5, 0)];
		const listed = (teamA: string, teamB: string) =>
			sides(run([...feeders, { ...open('RO16-1'), teamA, teamB }]).get('RO16-1'));

		expect(listed('TBD', 'cat')).toEqual(['ann', 'cat']);
		// The sheet may put a player on the other side, or list the one who lost
		expect(listed('cat', 'TBD')).toEqual(['cat', 'ann']);
		expect(listed('TBD', 'dan')).toEqual(['ann', 'dan']);
		// Someone from neither match leaves no way to tell which side is open
		expect(listed('zed', 'TBD')).toEqual(['zed', 'TBD']);
		expect(listed('dan', 'bob')).toEqual(['dan', 'bob']);
	});

	it('leaves the Round of 32, other tournaments and the source untouched', () => {
		const matches = [played('RO32-1', 'ann', 'bob', 5, 0), played('PO-1', 'eve', 'fay', 5, 0)];
		const current = run(matches);
		expect(sides(current.get('RO32-2'))).toEqual(['TBD', 'TBD']);
		expect(current.result).toHaveLength(current.all.length);
		expect(current.all.find((m) => m.id === 'RO16-1')?.teamA).toBe('TBD');

		const other = run(matches, 'oddt-18');
		expect(other.result).toEqual(other.all);
	});
});
