import { describe, expect, it } from 'vitest';
import {
	computeQualifierTotalsAndRanks,
	parseMappoolGrid,
	parseMultiSectionScheduleMatches,
	parseStaffGrid
} from '../../../scripts/tournaments/parsers/shared.ts';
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
