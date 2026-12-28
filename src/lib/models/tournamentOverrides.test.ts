import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { TournamentSchema } from './tournament.ts';
import {
	applyTournamentOverrides,
	TournamentEditionOverrideSchema
} from './tournamentOverrides.ts';

const base = v.parse(TournamentSchema, {
	slug: 'oddt-19',
	name: 'ODDT 19',
	shortName: 'ODDT 19',
	year: 2026,
	startDate: '2026-12-01',
	format: '1v1',
	status: 'ongoing',
	standings: [],
	matches: [{ id: 'PO-1', round: 'Play-Off', teamA: 'a', teamB: 'b', scoreA: 1, scoreB: 0 }]
});

describe('match patches', () => {
	it('names the pool a match used', () => {
		const edition = v.parse(TournamentEditionOverrideSchema, {
			matchPatches: { 'Play-Off::a::b': { poolRound: 'Quarterfinals' } }
		});

		expect(applyTournamentOverrides(base, undefined, edition).matches[0]).toMatchObject({
			round: 'Play-Off',
			poolRound: 'Quarterfinals'
		});
	});

	it('applies picks, bans and detailed per-player map stats', () => {
		const stats = {
			username: 'a',
			score: 1000000,
			rank: 'S',
			mods: ['HD'],
			accuracy: 99.5,
			maxCombo: 500,
			pp: 200,
			great: 400,
			ok: 3,
			meh: 1,
			miss: 0,
			sliderTicks: 10,
			sliderTicksMax: 10,
			sliderEnds: 99,
			sliderEndsMax: 100
		};
		const edition = v.parse(TournamentEditionOverrideSchema, {
			matchPatches: {
				'Play-Off::a::b': {
					bansA: ['NM1'],
					bansB: ['HR1'],
					picksA: ['NM2'],
					picksB: ['FM1'],
					maps: [{ slot: 'NM2', winner: 'A', playerScoresA: [stats] }]
				}
			}
		});

		const match = applyTournamentOverrides(base, undefined, edition).matches[0];

		expect(match).toMatchObject({
			bansA: ['NM1'],
			bansB: ['HR1'],
			picksA: ['NM2'],
			picksB: ['FM1']
		});
		expect(v.parse(TournamentSchema, { ...base, matches: [match] }).matches[0].maps).toEqual([
			{ slot: 'NM2', winner: 'A', playerScoresA: [stats] }
		]);
	});
});

describe('qualifier ids', () => {
	const entities = {
		players: { main: { uid: 7, username: 'main', aliases: ['other'] } },
		beatmaps: {}
	};
	const uids = (qualifiers: object[]) =>
		applyTournamentOverrides(
			v.parse(TournamentSchema, { ...base, qualifiers }),
			entities
		).qualifiers?.map((q) => q.uid);

	it('links an entry by an alias', () => {
		expect(uids([{ rank: 1, username: 'other' }])).toEqual([7]);
	});

	it('does not give a second row the account another row already has', () => {
		expect(
			uids([
				{ rank: 1, username: 'other' },
				{ rank: 2, username: 'main', uid: 7 }
			])
		).toEqual([undefined, 7]);
	});
});
