import { describe, expect, it } from 'vitest';
import type { Tournament } from '../models/tournament.ts';
import { applyTournamentOverrides } from '../models/tournamentOverrides.ts';
import {
	applyProofs,
	finishedMisses,
	matchRows,
	parseBotMessage,
	parseRoom,
	roomPlayerRow,
	rosterIds,
	tieBotResults,
	tieRoom,
	toProof,
	type MatchRow
} from '../../../scripts/tournaments/misses.ts';
import {
	judgeMap,
	matchDay,
	multipliers,
	scoreV2,
	songOf,
	type StoredScore
} from '../../../scripts/tournaments/missLookup.ts';

const row: MatchRow = {
	matchKey: 'm1',
	map: 0,
	side: 'A',
	uid: 1,
	username: 'Alpha',
	score: 900_000,
	round: 'Finals'
};
const aliases = new Map<number, string[]>();
const window = { from: '2030-01-01', to: '2030-03-01' };

const botMessage = (value: string, isBot = true) => ({
	id: '1',
	timestamp: '2030-01-10T12:00:00Z',
	author: { isBot },
	embeds: [{ fields: [{ name: 'Result', value }] }]
});

describe('bot messages', () => {
	it('reads both layouts and ignores people', () => {
		const plain = 'Alpha - (NM): **900,000** - **S** - 99.10% - 0 ❌';
		const ranked = '#1 Beta - Red: __800,000__\n800,000 - :rankingA: - 300x - 98.00% - 2 ❌';
		expect(parseBotMessage(botMessage(plain))).toMatchObject([{ name: 'Alpha', miss: 0 }]);
		expect(parseBotMessage(botMessage(ranked))).toMatchObject([
			{ name: 'Beta', score: 800_000, miss: 2 }
		]);
		expect(parseBotMessage(botMessage(plain, false))).toEqual([]);
	});

	it('needs the same player, and reports a clean score under another name', () => {
		const result = { day: '2030-01-10', score: 900_000, miss: 0, messageId: '1' };
		const same = tieBotResults('t', [row], [{ ...result, name: 'alpha' }], window, aliases);
		expect(same.proofs).toMatchObject([{ uid: 1, miss: 0 }]);
		const other = tieBotResults('t', [row], [{ ...result, name: 'Gamma' }], window, aliases);
		expect(other.proofs).toEqual([]);
		expect(other.doubtful).toHaveLength(1);
	});
});

describe('match rooms', () => {
	const player = { userName: 'Alpha', userId: 1, score: 900_000, hit300: 90, hit100: 10, hit0: 0 };
	const other = { userName: 'Beta', userId: 2, score: 1, hit300: 100, hit0: 0 };

	it('gives no miss count to a player who left early', () => {
		const left = { ...player, hit300: 40 };
		expect(finishedMisses(player, [player, other])).toBe(0);
		expect(finishedMisses(left, [left, other])).toBeUndefined();
		const tied = tieRoom('t', [row], parseRoom([{ scores: [left, other] }]), aliases, 'room');
		expect(tied.proofs).toEqual([]);
		expect(tied.doubtful).toHaveLength(1);
	});

	it('reads snake case replies and drops team totals', () => {
		const [session] = parseRoom({
			sessions: [
				{
					id: 's',
					scores: [
						{ user_name: 'Alpha', user_id: 1, score: 5, hit300: 1, hit0: 0 },
						{ user_name: 'Red Team', score: 9, hit300: 500 }
					]
				}
			]
		});
		expect(session.scores).toEqual([{ userId: 1, userName: 'Alpha', score: 5, miss: 0 }]);
	});
});

describe('player ids', () => {
	const tournament = {
		slug: 't',
		standings: [
			{
				players: [
					{ uid: 5000, username: 'Alpha' },
					{ uid: 111, username: 'Beta' }
				]
			}
		],
		mappools: [],
		matches: []
	} as unknown as Tournament;
	const entities = {
		beatmaps: {},
		players: {
			beta: { uid: 222, username: 'Beta', replacesUids: [111] },
			gamma: { uid: 300, username: 'Gamma', aliases: ['OldGamma'] }
		}
	};

	it('takes a room player id from the roster by name, never from the room', () => {
		const idOf = rosterIds(tournament, entities);
		const row = (userName: string) => roomPlayerRow({ userName, score: 1, miss: 0 }, idOf);
		expect(row('alpha')).toEqual({ uid: 5000, username: 'alpha', score: 1, miss: 0 });
		expect(row('OldGamma')).toHaveProperty('uid', 300);
		expect(row('Stranger')).not.toHaveProperty('uid');
	});

	it('replaces an id the sheet has wrong, wherever it appears', () => {
		const merged = applyTournamentOverrides(
			{
				...tournament,
				matches: [{ round: 'Finals', teamA: 'Beta', teamB: 'Alpha', uidA: 111 }]
			} as unknown as Tournament,
			entities
		);
		expect(merged.standings[0].players[1].uid).toBe(222);
		expect(merged.matches![0].uidA).toBe(222);
	});
});

describe('writing miss counts', () => {
	const tournament = {
		matches: [
			{
				id: 'm1',
				round: 'Finals',
				teamA: 'Alpha',
				teamB: 'Beta',
				playersA: [{ uid: 1, username: 'Alpha' }],
				playersB: [{ uid: 2, username: 'Beta' }],
				maps: [{ scoreA: 900_000, scoreB: 0 }]
			}
		]
	} as unknown as Tournament;

	it('writes out the row of a 1v1 map without touching scores', () => {
		const rows = matchRows(tournament);
		expect(rows).toHaveLength(1);
		const maps = tournament.matches![0].maps!;
		const applied = applyProofs(maps, [toProof('t', rows[0], 0, 'discord', 'x')]);
		expect(applied.maps[0]).toEqual({
			scoreA: 900_000,
			scoreB: 0,
			playerScoresA: [{ uid: 1, username: 'Alpha', score: 900_000, miss: 0 }]
		});
		expect(maps[0]).not.toHaveProperty('playerScoresA');
	});

	it('keeps a recorded count that disagrees', () => {
		const maps = [{ playerScoresA: [{ uid: 1, username: 'Alpha', score: 900_000, miss: 3 }] }];
		const applied = applyProofs(maps, [toProof('t', row, 0, 'lookup', 'x')]);
		expect(applied.maps).toEqual(maps);
		expect(applied.conflicts).toHaveLength(1);
	});
});

describe('lookups', () => {
	it('reads match days and song names', () => {
		expect(matchDay('20/6 - 14:30', '2030-06-01')).toBe(Date.UTC(2030, 5, 20) / 1000);
		expect(matchDay('7:00 UTC 8/1', '2029-12-01')).toBe(Date.UTC(2030, 0, 8) / 1000);
		expect(songOf('Artist - Title (Mapper) [Hard]')).toBe('artisttitle');
	});

	it('accepts a multiplier only when three players agree on it', () => {
		const at = (uid: number) => ({ uid, ratio: 1.06 });
		expect(multipliers([at(1), at(2)])).toEqual([]);
		expect(multipliers([at(1), at(2), at(3)])).toEqual([1.06]);
	});

	it('proves a clean play on a map two match players played, when the sheet fits', () => {
		const day = Date.UTC(2030, 0, 10) / 1000;
		const stored = (uid: number, miss: number): StoredScore => ({
			uid,
			miss,
			hash: 'abcdef123456',
			filename: 'map',
			date: day,
			score: 1,
			combo: 500,
			accuracy: 1
		});
		const sheet = Math.round(scoreV2(500, 500, 1));
		const rows = [
			{ ...row, score: sheet, date: '10/1' },
			{ ...row, uid: 2, date: '10/1' }
		];
		const edition = {
			tournament: { slug: 't', startDate: '2030-01-01' } as Tournament,
			rows,
			from: day,
			to: day,
			songs: new Map<string, string>()
		};
		expect(judgeMap(edition, [stored(1, 0)]).proofs).toEqual([]);
		expect(judgeMap(edition, [stored(1, 0), stored(2, 4)]).proofs).toMatchObject([{ uid: 1 }]);

		// A multiplier is believed only for the slot's own song
		const scaled = {
			...edition,
			rows: [1, 2, 3].map((uid) => ({ ...row, uid, score: sheet * 1.06, date: '10/1' }))
		};
		const plays = [stored(1, 0), stored(2, 0), stored(3, 0)];
		expect(judgeMap(scaled, plays).proofs).toEqual([]);
		const known = { ...scaled, songs: new Map([['Finals|undefined', 'map']]) };
		expect(judgeMap(known, plays).proofs).toHaveLength(3);
	});
});
