import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { TournamentSchema } from './tournament.ts';
import { PlayerEnricher } from '../../../scripts/tournaments/playerEnricher.ts';
import { correctRoomNames, roomPlayerRow, rosterIds } from '../../../scripts/tournaments/misses.ts';
import {
	applyTournamentOverrides,
	correctEditionPlayers,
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

describe("an edition's own players", () => {
	// Everywhere else "Shared" is account 7
	const entities = {
		players: {
			shared: { uid: 7, username: 'Shared', aliases: ['OldShared'] },
			local: { uid: 9, username: 'Local', aliases: ['OtherLocal'] }
		},
		beatmaps: {}
	};
	const edition = v.parse(TournamentEditionOverrideSchema, {
		players: { Shared: { uid: 5, username: 'Local', countryCode: 'FR' } }
	});
	const row = (score: number) => ({ username: 'Shared', score });
	const raw = v.parse(TournamentSchema, {
		...base,
		standings: [
			{ placement: '1st', players: [{ username: 'shared' }] },
			{ placement: '2nd', players: [{ username: 'OldShared', uid: 7 }] }
		],
		staff: [{ role: 'Referee', players: [{ username: 'Shared' }] }],
		qualifiers: [
			{ rank: 1, username: 'Shared' },
			{ rank: 2, username: 'OldShared', uid: 7 }
		],
		matches: [
			{
				id: 'M-1',
				round: 'Finals',
				teamA: 'Shared',
				teamB: 'OldShared',
				scoreA: 1,
				scoreB: 0,
				maps: [{ playerScoresA: [row(10)], playerScoresB: [{ username: 'OldShared', score: 5 }] }]
			}
		]
	});

	it('win over the shared player list, in every kind of row', () => {
		const result = applyTournamentOverrides(raw, entities, edition);
		const local = { uid: 5, username: 'Local' };

		expect(result.standings[0].players[0]).toMatchObject({ ...local, countryCode: 'FR' });
		expect(result.staff[0].players[0]).toMatchObject(local);
		expect(result.qualifiers[0]).toMatchObject({ ...local, countryCode: 'FR' });
		expect(result.matches[0]).toMatchObject({ teamA: 'Local', uidA: 5, playersA: [local] });
		expect(result.matches[0].maps?.[0].playerScoresA).toEqual([{ ...local, score: 10 }]);
	});

	it('leave the other account of the edition alone', () => {
		const result = applyTournamentOverrides(raw, entities, edition);
		const other = { uid: 7, username: 'OldShared' };

		expect(result.standings[1].players[0]).toMatchObject(other);
		expect(result.qualifiers[1]).toMatchObject(other);
		expect(result.matches[0]).toMatchObject({ teamB: 'OldShared', uidB: 7 });
		expect(result.matches[0].maps?.[0].playerScoresB?.[0]).toMatchObject(other);
	});

	it('change nothing in an edition that names none', () => {
		const other = v.parse(TournamentEditionOverrideSchema, { description: 'x' });
		const result = applyTournamentOverrides(raw, entities, other);

		expect(correctEditionPlayers(raw, other)).toBe(raw);
		expect(result.standings[0].players[0]).toMatchObject({ uid: 7, username: 'shared' });
		expect(result.matches[0].maps?.[0].playerScoresA).toEqual([{ ...row(10), uid: 7 }]);
	});

	it('replace an id an earlier import gave the name', () => {
		const wrong = { ...raw, qualifiers: [{ rank: 1, username: 'Shared', uid: 7 }] };
		expect(applyTournamentOverrides(wrong, entities, edition).qualifiers[0]).toMatchObject({
			uid: 5,
			username: 'Local'
		});
	});

	it('keep the name of a team called like the player', () => {
		const teams = v.parse(TournamentSchema, {
			...raw,
			standings: [{ placement: '1st', teamName: 'Shared', players: [{ username: 'Shared' }] }]
		});
		const result = applyTournamentOverrides(teams, entities, edition);

		expect(result.standings[0]).toMatchObject({ teamName: 'Shared', players: [{ uid: 5 }] });
		expect(result.matches[0]).toMatchObject({ teamA: 'Shared', uidA: 5 });
	});

	it('still join a pair to its roster by the names of both', () => {
		const pair = v.parse(TournamentSchema, {
			...raw,
			format: '2v2',
			standings: [{ placement: '1st', players: [{ username: 'Shared' }, { username: 'Mate' }] }],
			matches: [{ ...raw.matches[0], teamA: 'Mate & Shared', maps: [] }]
		});
		expect(applyTournamentOverrides(pair, entities, edition).matches[0]).toMatchObject({
			teamA: 'Mate & Local',
			playersA: [{ username: 'Local', uid: 5 }, { username: 'Mate' }]
		});
	});

	it('reach the import before cached profiles can link the name', async () => {
		const enricher = new PlayerEnricher('/nonexistent');
		enricher.recordKnownPlayer(7, 'Shared', 'DE');
		enricher.save = () => {};
		const corrected = correctEditionPlayers(raw, edition);
		await enricher.enrichTournament(corrected, false);

		expect(applyTournamentOverrides(corrected, entities, edition).qualifiers[0]).toMatchObject({
			uid: 5,
			username: 'Local',
			countryCode: 'FR'
		});
	});

	it('hold after a forced refresh of the match rooms', () => {
		const room = () => ({ sessions: [{ scores: [{ userName: 'Shared', score: 20 }] }] });
		const refresh = (own: typeof edition) => {
			const imported = applyTournamentOverrides(raw, entities, own);
			const idOf = rosterIds(imported, entities, own);
			const { sessions } = correctRoomNames(room(), own);
			const playerScoresA = sessions[0].scores.map((s) => roomPlayerRow(s, idOf));
			const patched = { ...own, matchPatches: { 'M-1': { maps: [{ playerScoresA }] } } };
			return applyTournamentOverrides(imported, entities, patched).matches[0].maps;
		};

		expect(refresh(edition)).toEqual([
			{ playerScoresA: [{ uid: 5, username: 'Local', score: 20 }] }
		]);
		expect(refresh({})).toEqual([{ playerScoresA: [{ uid: 7, username: 'Shared', score: 20 }] }]);
	});

	it('correct the match patches already written', () => {
		const patched = {
			...edition,
			matchPatches: { 'M-1': { maps: [{ playerScoresA: [{ ...row(30), uid: 7 }] }] } }
		};
		expect(applyTournamentOverrides(raw, entities, patched).matches[0].maps).toEqual([
			{ playerScoresA: [{ uid: 5, username: 'Local', score: 30 }] }
		]);
	});
});
