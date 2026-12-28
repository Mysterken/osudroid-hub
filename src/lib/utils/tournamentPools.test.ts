import { describe, expect, it } from 'vitest';
import { findPoolMap, lastRoundFirst } from '#lib/utils/tournamentPools.ts';

const pool = (round: string, slots = ['NM1']) => ({
	round,
	maps: slots.map((slot) => ({ slot, title: `${round} ${slot}` }))
});

const rounds = [
	pool('Grand Finals', ['NM1', 'NM6']),
	pool('Finals'),
	pool('Semifinals'),
	pool('Quarterfinals'),
	pool('Qualifiers')
];

describe('findPoolMap', () => {
	it.each(['Grand Finals', 'Finals', 'Semifinals', 'Quarterfinals'])(
		'finds the pool named exactly %s, whatever the order of the pools',
		(round) => {
			expect(findPoolMap(rounds, { round }, 'nm1')?.title).toBe(`${round} NM1`);
			expect(findPoolMap(rounds.toReversed(), { round }, 'nm1')?.title).toBe(`${round} NM1`);
		}
	);

	it('takes the pool a match names over the one of its round', () => {
		const match = { round: 'Losers Finals', poolRound: 'Grand Finals' };
		expect(findPoolMap(rounds, match, 'NM6')?.title).toBe('Grand Finals NM6');
		expect(findPoolMap(rounds, { round: 'Finals', poolRound: 'Semifinals' }, 'NM1')?.title).toBe(
			'Semifinals NM1'
		);
	});

	it('never falls back to a map of another round', () => {
		expect(findPoolMap(rounds, { round: 'Losers Round 1' }, 'NM1')).toBeUndefined();
		expect(findPoolMap(rounds, { round: 'Losers Semifinals' }, 'NM1')).toBeUndefined();
		expect(findPoolMap(rounds, { round: 'Finals' }, 'NM6')).toBeUndefined();
		expect(findPoolMap(rounds, { round: 'Finals' })).toBeUndefined();
	});
});

describe('lastRoundFirst', () => {
	it('turns a list around only when it ends with the finals', () => {
		expect(lastRoundFirst(rounds.toReversed())).toEqual(rounds);
		expect(lastRoundFirst(rounds)).toEqual(rounds);
		const running = [pool('Round of 32'), pool('Play-Off'), pool('Qualifiers')];
		expect(lastRoundFirst(running)).toEqual(running);
	});
});
