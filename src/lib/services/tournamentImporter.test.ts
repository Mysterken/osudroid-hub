import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	computeQualifierTotalsAndRanks,
	parseMappoolGrid,
	parseMultiSectionScheduleMatches,
	parseQualifiersGrid,
	parseStaffGrid,
	parseStandardTabsEdition
} from '../../../scripts/tournaments/parsers/shared.ts';
import { resolveBpmRanges } from '../../../scripts/tournaments/bpmRanges.ts';
import type { Grid } from '../../../scripts/tournaments/types.ts';
import {
	canonicalMatchId,
	mergeOddt19Matches,
	parseScheduledOddt19Matches
} from '../../../scripts/tournaments/editions/oddt-19.ts';

function toGrid(rows: string[][]): Grid {
	return rows.map((row) => row.map((text) => ({ text })));
}

describe('ODDT 19 importer helpers', () => {
	it('normalizes zero-padded and unpadded match IDs', () => {
		expect(canonicalMatchId('RO32-01')).toBe('RO32-1');
		expect(canonicalMatchId('RO32-1')).toBe('RO32-1');
		expect(canonicalMatchId('PO-09')).toBe('PO-9');
		expect(canonicalMatchId('PO-10')).toBe('PO-10');
		expect(canonicalMatchId('CBF')).toBe('CBF');
	});

	it('preserves sheet match IDs, sorts Play-Off numerically, and populates RO32 bracket slots', () => {
		const scheduleGrid = toGrid([
			['', 'ROUND OF 32'],
			['', 'Match ID', 'Room ID', 'Time (DD/MM/YYYY, UTC)', 'Player 1', 'Result', '', 'Player 2'],
			['', 'RO32-1', '', '', 'MG_Arcadia', '', '', 'xukosa'],
			['', 'RO32-2', '', '', 'ambiii_', '', '', 'ManhattanCafe'],
			['', 'PLAYOFF'],
			[
				'No.',
				'Match ID',
				'Room ID',
				'Time (DD/MM/YYYY, UTC)',
				'Player 1',
				'Result',
				'',
				'Player 2',
				'Referee'
			],
			['1', 'PO-1', '', '17/12/2026 17:00', 'xukosa', '5', '0', 'Bunnn', 'chiimaera_'],
			['2', 'PO-10', '', '20/12/2026 14:30', 'Sunny_sanich', '5', '3', 'ManhattanCafe', 'RefA'],
			['3', 'PO-2', '', '19/12/2026 15:00', 'Zalver', '5', '0', 'Will_Ramos', 'minico'],
			['', 'PO-17', '', '21/12/2026 14:00', 'ImHira', '2', '5', 'ManhattanCafe', 'SiXiG']
		]);

		const parsed = parseMultiSectionScheduleMatches(scheduleGrid);
		const scheduled = parseScheduledOddt19Matches(scheduleGrid);
		const merged = mergeOddt19Matches(parsed, scheduled);

		const playoffs = merged.filter((m) => m.round === 'Play-Off');
		expect(playoffs.map((m) => m.id)).toEqual(['PO-1', 'PO-2', 'PO-10', 'PO-17']);
		expect(playoffs[1]).toMatchObject({
			id: 'PO-2',
			teamA: 'Zalver',
			teamB: 'Will_Ramos',
			scoreA: 5,
			scoreB: 0,
			referee: 'minico'
		});
		expect(playoffs[3]).toMatchObject({
			id: 'PO-17',
			teamA: 'ImHira',
			teamB: 'ManhattanCafe',
			scoreA: 2,
			scoreB: 5
		});

		const ro32 = merged.filter((m) => m.round === 'Round of 32');
		expect(ro32).toHaveLength(16);
		expect(ro32[0]).toMatchObject({
			id: 'RO32-1',
			teamA: 'MG_Arcadia',
			teamB: 'xukosa',
			scoreA: 0,
			scoreB: 0
		});
		expect(ro32[0].resultType).toBeUndefined();
		expect(ro32[1]).toMatchObject({
			id: 'RO32-2',
			teamA: 'ambiii_',
			teamB: 'ManhattanCafe'
		});
		expect(ro32[2]).toMatchObject({
			id: 'RO32-3',
			teamA: 'TBD',
			teamB: 'TBD'
		});
	});

	it('keeps a scheduled row that names only one player', () => {
		const matches = parseScheduledOddt19Matches(
			toGrid([
				['ROUND OF 16'],
				['Match ID', 'Player 1', 'Player 2'],
				['RO16-1', 'Jacksun', ''],
				['RO16-2', 'TBD', 'qm'],
				['RO16-3', 'TBD', '']
			])
		);
		expect(matches.map((m) => [m.id, m.teamA, m.teamB])).toEqual([
			['RO16-1', 'Jacksun', 'TBD'],
			['RO16-2', 'TBD', 'qm']
		]);
	});

	it('ignores negative sentinel Droid SR values in mappools', () => {
		const mappoolGrid = toGrid([
			['', 'ROUND OF 32'],
			[
				'',
				'Mods',
				'Background Preview',
				'Beatmap Name',
				'Description',
				'Star Rating',
				'Droid SR',
				'AR',
				'OD',
				'CS',
				'HP',
				'Length',
				'BPM',
				'Beatmap ID',
				'Creator',
				'Nominator'
			],
			[
				'',
				'PR2',
				'',
				'lapix - Morning Glow (feat. kradness) [Dawn]',
				'mech tech',
				'6.24',
				'-1.00',
				'9.5',
				'8.0',
				'4.0',
				'5.0',
				'03:53',
				'175',
				'1183208',
				'Cassu2',
				'quantumvortex'
			]
		]);

		const { mappools } = parseMappoolGrid(mappoolGrid);
		expect(mappools).toHaveLength(1);
		expect(mappools[0].maps[0].sr).toBe(6.24);
		expect(mappools[0].maps[0].droidSr).toBeUndefined();
	});

	it('falls back to Discord Name in staff sheet when osu!droid Username is blank', () => {
		const staffGrid = toGrid([
			['Discord Name', 'Tour UID', 'osu!droid Username', 'Discord ID', 'Role'],
			['chiimaera_', '59', 'Chiimaera', '123', 'Streamer'],
			['quertzy', '', '', '', 'Streamer']
		]);

		const groups = parseStaffGrid(staffGrid);
		expect(groups).toHaveLength(1);
		expect(groups[0].role).toBe('Streamer');
		expect(groups[0].players.map((p) => p.username)).toEqual(['Chiimaera', 'quertzy']);
	});

	it('computes qualifier total scores and standard competition per-map ranks', () => {
		const ranked = computeQualifierTotalsAndRanks([
			{
				rank: 1,
				username: 'Alice',
				zSum: 10.5,
				mapScores: { NM1: { score: 1_000_000 }, HR1: { score: 800_000 } }
			},
			{
				rank: 2,
				username: 'Bob',
				zSum: 9.2,
				mapScores: { NM1: { score: 1_000_000 }, HR1: { score: 900_000 } }
			},
			{
				rank: 3,
				username: 'Carol',
				zSum: 5.0,
				mapScores: { NM1: { score: 750_000 }, HR1: { score: 600_000 } }
			}
		]);

		expect(ranked[0]).toMatchObject({
			totalScore: 1_800_000,
			mapScores: {
				NM1: { rank: 1, score: 1_000_000 },
				HR1: { rank: 2, score: 800_000 }
			}
		});
		expect(ranked[1]).toMatchObject({
			totalScore: 1_900_000,
			mapScores: {
				NM1: { rank: 1, score: 1_000_000 },
				HR1: { rank: 1, score: 900_000 }
			}
		});
		expect(ranked[2]).toMatchObject({
			totalScore: 1_350_000,
			mapScores: {
				NM1: { rank: 3, score: 750_000 },
				HR1: { rank: 3, score: 600_000 }
			}
		});
	});
});

describe('mappool cells with more than one number', () => {
	const HEADER = ['Mods', 'Beatmap Name', 'SR', 'AR', 'OD', 'CS', 'HP', 'BPM', 'Beatmap ID'];
	const readMap = (slot: string, stats: string[], beatmapId = '1') =>
		parseMappoolGrid(
			toGrid([['FINALS'], HEADER, [slot, 'Aria - Dusk [Hard]', ...stats, beatmapId]])
		).mappools;
	const readStats = (...stats: string[]) => {
		const { sr, ar, od, cs, hp } = readMap('FM1', [...stats, '180'])[0].maps[0];
		return [sr, ar, od, cs, hp];
	};
	const readBpm = (cell: string, slot = 'NM1', known?: number, beatmapId = '1') => {
		const mappools = readMap(slot, ['5', '9', '8', '4', '6', cell], beatmapId);
		resolveBpmRanges(mappools, {
			players: {},
			beatmaps: known === undefined ? {} : { 'b:1': { beatmapId: 1, bpm: known } }
		});
		expect(mappools[0].maps[0]).not.toHaveProperty('bpmRange');
		return mappools[0].maps[0].bpm;
	};

	it('keeps the value without mods of a "without / with HardRock" cell', () => {
		expect(readStats('5.01/5.41', '9/10', '8 / 10', '3.8/4.8', '6/8.4')).toEqual([
			5.01, 9, 8, 3.8, 6
		]);
		expect(readStats('6/7.05', '9,2/10', '7.83 /10', '4/ 5', '5,5 / 7,7')).toEqual([
			6, 9.2, 7.83, 4, 5.5
		]);
	});

	it('reads a single number as before', () => {
		expect(readStats('5.41', '9', '8.25', '4.2', '10')).toEqual([5.41, 9, 8.25, 4.2, 10]);
		expect(readStats('5.41*', '-1.00', '', '-', '0')).toEqual([
			5.41,
			undefined,
			undefined,
			undefined,
			undefined
		]);
		expect(readBpm('182.5', 'NM1', 200)).toBe(182.5);
		expect(readBpm('180 BPM', 'DT1', 200)).toBe(180);
	});

	it('takes the main BPM a range names in brackets', () => {
		expect(readBpm('120 - 270 (196)', 'NM1', 150)).toBe(196);
		expect(readBpm('120-270 (196.5)', 'DT1')).toBe(196.5);
	});

	it('takes the known BPM of the beatmap when it lies in the range', () => {
		expect(readBpm('52 - 250', 'NM1', 250)).toBe(250);
		expect(readBpm('70.5–307.5', 'HD1', 160)).toBe(160);
		expect(readBpm('222 - 237', 'DT1', 158)).toBe(237);
		expect(readBpm('170 - 180', 'DT1', 117.98)).toBe(176.97);
	});

	it('keeps the low end of a range without a fitting known BPM', () => {
		expect(readBpm('52 - 250')).toBe(52);
		expect(readBpm('52 - 250', 'NM1', 251)).toBe(52);
		expect(readBpm('222 - 237', 'NM1', 158)).toBe(222);
		expect(readBpm('150 - 170', 'DT1', 158)).toBe(150);
		expect(readBpm('52 - 250', 'NM1', 200, '2')).toBe(52);
	});
});

describe('qualifier summary rows', () => {
	it('are not players', () => {
		const entries = parseQualifiersGrid(
			toGrid([
				['Player', 'Time Slot', 'NM1', 'HD1'],
				['Total Recall', 'SAT1', '900,000', '800,000'],
				['Zed Score', 'SAT1', '700,000', '600,000'],
				['Total Count', '(Except 0)', '2', '2'],
				['Average Score', '(Except 0)', '800000', '700000'],
				['Z Score', '', '12.5', '10.5']
			])
		);
		expect(entries.map((e) => e.username)).toEqual(['Total Recall', 'Zed Score']);
	});
});

describe('qualifier tabs of an edition', () => {
	afterEach(() => vi.unstubAllGlobals());

	const SCORES = ['#1', '1,900,000', '#2', '1,700,000'];
	const SLOTS = ['', 'QUALIFIER RESULT', '', '', 'NM1', '', 'HD1', ''];
	const row = (rank: string, name: string) => ['', rank, name, '3,600,000', ...SCORES];
	const entry = (rank: number, username: string) => ({
		rank,
		username,
		totalScore: 3_600_000,
		mapScores: { NM1: { rank: 1, score: 1_900_000 }, HD1: { rank: 2, score: 1_700_000 } }
	});

	/** Imports an edition whose sheet has only these tabs. */
	async function importTabs(tabs: Record<string, string[][]>, isTeam = true) {
		const names = Object.keys(tabs);
		vi.stubGlobal('fetch', async (input: string) => {
			const url = new URL(input);
			if (url.pathname.endsWith('/htmlview')) {
				return new Response(
					names.map((name, gid) => `items.push({name: "${name}", gid: "${gid}"});`).join('')
				);
			}
			if (!url.pathname.endsWith('/export')) return new Response('');
			const rows = tabs[names[Number(url.searchParams.get('gid'))]];
			return new Response(
				rows.map((cells) => cells.map((cell) => `"${cell}"`).join(',')).join('\n')
			);
		});
		const { qualifiers, teamQualifiers } = await parseStandardTabsEdition(
			{
				edition: 99,
				slug: 'cup-99',
				shortName: 'CUP 99',
				name: 'Invented Cup',
				year: 2020,
				startDate: '2020-01-01',
				sheetId: 'invented',
				format: isTeam ? '2v2' : '1v1'
			},
			{ isTeam }
		);
		return { qualifiers, teamQualifiers };
	}

	it('reads a lone tab of teams as team rows, named without their players', async () => {
		const result = await importTabs({
			'Qualifier Result': [
				SLOTS,
				['', '#', 'Team', 'Total'],
				row('#1', 'Paper Kites\nMaple + Birch'),
				row('#2', 'Salt + Pepper\nCedar + Willow'),
				row('#2', 'Lone Name')
			]
		});
		expect(result).toEqual({
			qualifiers: [],
			teamQualifiers: [entry(1, 'Paper Kites'), entry(2, 'Salt + Pepper'), entry(2, 'Lone Name')]
		});
	});

	it('keeps reading a team tab beside an individual one', async () => {
		const result = await importTabs({
			'Qualifiers Results': [SLOTS, ['', '#', 'Team Name', 'Total'], row('#1', 'Paper Kites')],
			'Qualifiers Results (Indv.)': [SLOTS, ['', '#', 'Player Name', 'Total'], row('#1', 'Maple')]
		});
		expect(result).toEqual({
			qualifiers: [entry(1, 'Maple')],
			teamQualifiers: [entry(1, 'Paper Kites')]
		});
	});

	it('keeps reading a lone tab of players as players', async () => {
		const players = { qualifiers: [entry(1, 'Maple')], teamQualifiers: undefined };
		const tab = (header: string) => ({
			'Qualifier Result': [SLOTS, ['', '#', header, 'Total'], row('#1', 'Maple')]
		});
		expect(await importTabs(tab('Player'))).toEqual(players);
		expect(await importTabs(tab('Player'), false)).toEqual(players);
		expect(await importTabs(tab('Team'), false)).toEqual(players);
	});
});
