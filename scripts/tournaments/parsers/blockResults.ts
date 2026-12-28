import type { TournamentMatch } from '../../../src/lib/models/tournament.ts';
import type { Grid } from '../types.ts';
import { compact, nonEmptyArr, SLOT_REGEX } from './shared.ts';

/** ODDT 11 and 12 give their first matches their own tab: four match blocks side by side. */
const BLOCK_COLUMNS = [1, 5, 9, 13];
const MAX_BLOCK_ROWS = 19;

type MatchMap = NonNullable<TournamentMatch['maps']>[number];
type Side = 'A' | 'B';

const textAt = (grid: Grid, row: number, col: number) => (grid[row]?.[col]?.text ?? '').trim();

const isScore = (raw: string) => /^\d+$/.test(raw) || /^forfeited$/i.test(raw);

const slotOf = (raw: string) => {
	const slot = raw.replace(/\s+/g, '').toUpperCase();
	return SLOT_REGEX.test(slot) ? slot : undefined;
};

/** The ODDT 11 first round tab misspells two registered players. */
const MISSPELT_NAMES: Record<string, string> = {
	heliuncloride: 'heliumcloride',
	DeMeMeThEiFxD: 'DaMeMeThEiFxD'
};

const nameAt = (grid: Grid, row: number, col: number) => {
	const name = textAt(grid, row, col);
	return MISSPELT_NAMES[name] ?? name;
};

/** A labelled line such as `Referee : name`, empty when the sheet leaves a dash. */
function labelled(raw: string): string | undefined {
	const value = raw
		.replace(/^[^:]*:\s*/, '')
		.replace(/\s*\((?:alt|indirect|match)\)/i, '')
		.trim();
	return /^(|-|nein)$/i.test(value) ? undefined : value;
}

/** The arrow beside the scores points at the side that picked the map named under them. */
function pickerOf(arrow: string): Side | 'TB' | undefined {
	if (arrow.toUpperCase() === 'TB') return 'TB';
	if (arrow === '◀') return 'A';
	return arrow === '▶' ? 'B' : undefined;
}

function parseBlockMap(grid: Grid, row: number, col: number): MatchMap | null {
	const rawA = textAt(grid, row, col);
	const rawB = textAt(grid, row, col + 2);
	// One side blank is a score entered after the match was already decided
	if (!isScore(rawA) || !isScore(rawB)) return null;
	const scoreA = Number(rawA) || 0;
	const scoreB = Number(rawB) || 0;
	if (scoreA === 0 && scoreB === 0) return null;

	const pickedBy = pickerOf(textAt(grid, row, col + 1));
	const slot = pickedBy === 'TB' ? 'TB' : slotOf(textAt(grid, row + 1, col + 1));
	return compact({
		slot,
		pickedBy,
		scoreA,
		scoreB,
		winner: scoreA === scoreB ? undefined : ((scoreA > scoreB ? 'A' : 'B') as Side)
	});
}

function findResultRow(grid: Grid, start: number, col: number): number | undefined {
	for (let row = start; row < start + MAX_BLOCK_ROWS; row++) {
		if (/^result$/i.test(textAt(grid, row, col + 1))) return row;
	}
	return undefined;
}

export interface BlockRound {
	round: string;
	poolRound?: string;
	idPrefix: string;
}

function parseBlock(grid: Grid, row: number, col: number, info: BlockRound) {
	const header = textAt(grid, row, col).match(/^Match\s+(\d+)$/i);
	if (!header) return null;
	const teamA = nameAt(grid, row + 3, col);
	const teamB = nameAt(grid, row + 3, col + 2);
	const resultRow = findResultRow(grid, row + 4, col);
	if (!teamA || !teamB || resultRow === undefined) return null;
	const scoreA = Number(textAt(grid, resultRow, col));
	const scoreB = Number(textAt(grid, resultRow, col + 2));
	if (!Number.isFinite(scoreA) || !Number.isFinite(scoreB) || scoreA + scoreB === 0) return null;

	const maps: MatchMap[] = [];
	for (let r = row + 5; r < resultRow; r++) {
		const map = parseBlockMap(grid, r, col);
		if (map) maps.push(map);
	}
	const bansA = slotOf(textAt(grid, row + 4, col));
	const bansB = slotOf(textAt(grid, row + 4, col + 2));
	const picks = (side: Side) =>
		maps.flatMap((m) => (m.pickedBy === side && m.slot ? [m.slot] : []));

	return compact({
		id: `${info.idPrefix}${header[1]}`,
		round: info.round,
		poolRound: info.poolRound,
		bracket: 'upper' as const,
		date: labelled(textAt(grid, row + 1, col)),
		referee: labelled(textAt(grid, row + 2, col)),
		teamA,
		teamB,
		scoreA,
		scoreB,
		bansA: bansA ? [bansA] : undefined,
		bansB: bansB ? [bansB] : undefined,
		picksA: nonEmptyArr(picks('A')),
		picksB: nonEmptyArr(picks('B')),
		maps: nonEmptyArr(maps),
		resultType: maps.length ? undefined : ('forfeit' as const)
	}) satisfies TournamentMatch;
}

export function parseBlockResultsGrid(grid: Grid, info: BlockRound): TournamentMatch[] {
	const matches: Array<{ number: number; match: TournamentMatch }> = [];
	for (let row = 0; row < grid.length; row++) {
		for (const col of BLOCK_COLUMNS) {
			const match = parseBlock(grid, row, col, info);
			if (match) matches.push({ number: Number(match.id.slice(info.idPrefix.length)), match });
		}
	}
	return matches.sort((a, b) => a.number - b.number).map((entry) => entry.match);
}
