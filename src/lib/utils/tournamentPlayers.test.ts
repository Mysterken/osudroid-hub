import { describe, expect, it } from 'vitest';
import { countTournamentPlayers } from './tournamentPlayers.ts';

type Input = Parameters<typeof countTournamentPlayers>[0];

const event = (parts: Partial<Input>) =>
	({ format: '1v1', category: 'unofficial', standings: [], ...parts }) as Input;
const match = (teamA: string, teamB: string, extra: object = {}) => ({
	round: 'Final',
	teamA,
	teamB,
	scoreA: 0,
	scoreB: 0,
	...extra
});

describe('countTournamentPlayers', () => {
	it('counts players of standings, matches and qualifiers together, once each', () => {
		const count = countTournamentPlayers(
			event({
				standings: [{ placement: '1st', players: [{ username: 'Ann' }] }],
				matches: [match('ann', 'Bo')],
				qualifiers: [
					{ rank: 1, username: 'Bo' },
					{ rank: 2, username: 'Cy' }
				]
			})
		);
		expect(count).toBe(3);
	});

	it('identifies a player by uid, also where the same name has none', () => {
		const count = countTournamentPlayers(
			event({
				standings: [{ placement: '1st', players: [{ uid: 1, username: 'Ann' }] }],
				matches: [match('Ann', 'Annie', { uidB: 1 })]
			})
		);
		expect(count).toBe(1);
	});

	it('leaves out empty places', () => {
		const event1 = event({ matches: [match('TBD', 'BYE'), match('Winner of M1', '?')] });
		expect(countTournamentPlayers(event1)).toBe(0);
	});

	it('does not count team names', () => {
		const count = countTournamentPlayers(
			event({
				format: '2v2',
				matches: [match('Red', 'Blue', { playersA: [{ username: 'Ann' }, { username: 'Bo' }] })]
			})
		);
		expect(count).toBe(2);
	});

	it('prefers the recorded field size', () => {
		expect(countTournamentPlayers(event({ participantCount: 318 }))).toBe(318);
	});

	it('takes the standings of an official event as its field, whatever else names players', () => {
		const parts = {
			standings: [{ placement: 'QL', players: [{ uid: 1, username: 'Ann' }] }],
			qualifiers: [{ rank: 1, username: 'Ann under another name' }],
			matches: [match('Ann', 'Bo', { uidB: 2 })]
		};
		expect(countTournamentPlayers(event({ ...parts, category: 'official' }))).toBe(1);
		expect(countTournamentPlayers(event({ ...parts, category: 'unofficial' }))).toBe(3);
	});

	it('counts the players met so far while an official event has no standings', () => {
		const count = countTournamentPlayers(
			event({ category: 'official', qualifiers: [{ rank: 1, username: 'Ann' }] })
		);
		expect(count).toBe(1);
	});
});
