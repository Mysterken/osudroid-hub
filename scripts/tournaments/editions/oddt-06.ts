import type { TournamentMatch } from '../../../src/lib/models/tournament.ts';
import {
	derivePlacementsFromMatches,
	inferBracketAndRound,
	parseInfoGrid,
	parseMappoolGrid,
	parseTeamStandingsGrid,
	ROUND_HEADINGS,
	SLOT_REGEX
} from '../parsers/shared.ts';
import { fetchSheetGrid, fetchSpreadsheetTabs } from '../sheetClient.ts';
import type { ArchiveManifestEntry, EditionImporter, Grid } from '../types.ts';

const meta: ArchiveManifestEntry = {
	edition: 6,
	slug: 'oddt-6',
	shortName: 'ODDT 6',
	name: 'osu!droid 6th Discord Tournament',
	year: 2019,
	startDate: '2018-12-15',
	endDate: '2019-02-23',
	sheetId: '14xEpNe_J36h6-un5hJ2ZAH0eiRV7HhsF9Dx-xT49J7U',
	format: '2v2'
};

function parseOddt6Score(s?: string): number | undefined {
	const raw = (s ?? '').replace(/,/g, '').trim();
	if (!raw) return undefined;
	if (/^failed$/i.test(raw)) return 0;
	return /^\d+$/.test(raw) ? Number(raw) : undefined;
}

function detectOddt6SectionHeading(row: Grid[number]): string | null {
	if (row[4]?.text.trim()) return null;
	const joined = row
		.map((c) => c.text.trim())
		.join(' ')
		.toUpperCase();
	const heading = /\b3RD\s*PLACE\b/.test(joined)
		? '3RD PLACE'
		: ROUND_HEADINGS.find((h) => joined.includes(h));
	if (!heading) return null;
	return row.find((c) => c.text.trim())?.text.trim() ?? heading;
}

function findBlockInt(rows: Grid, col: number): number {
	for (const sr of rows) {
		const v = (sr[col]?.text ?? '').trim();
		if (/^\d{1,2}$/.test(v)) return Number(v);
	}
	return Number.NaN;
}

function findOddt6ResultScores(
	blockA: Grid,
	blockB: Grid
): { resCol: number; scoreA: number; scoreB: number } | null {
	for (const colCand of [32, 28, 24, 20]) {
		const scoreA = findBlockInt(blockA, colCand);
		const scoreB = findBlockInt(blockB, colCand);
		if (Number.isFinite(scoreA) && Number.isFinite(scoreB)) {
			return { resCol: colCand, scoreA, scoreB };
		}
	}
	return null;
}

function collectSidePlayerScores(
	p1: string,
	s1: number | undefined,
	p2: string,
	s2: number | undefined
): Array<{ username: string; score: number }> {
	return [
		{ username: p1, score: s1 },
		{ username: p2, score: s2 }
	].filter(
		(e): e is { username: string; score: number } => Boolean(e.username) && e.score !== undefined
	);
}

function resolveOddt6Picker(
	slot: string,
	pickA: string,
	pickB: string
): 'A' | 'B' | 'TB' | undefined {
	if (slot === 'TB') return 'TB';
	if (SLOT_REGEX.test(pickA)) return 'A';
	return SLOT_REGEX.test(pickB) ? 'B' : undefined;
}

function parseOddt6Maps(
	blockA: Grid,
	blockB: Grid,
	banCol: number,
	pA1: string,
	pB1: string
): NonNullable<TournamentMatch['maps']> {
	const pA2 = (blockA[1][4]?.text ?? '').trim();
	const pB2 = (blockB[1][4]?.text ?? '').trim();
	const maps: NonNullable<TournamentMatch['maps']> = [];

	for (let c = 5; c < banCol; c += 2) {
		const pickA = (blockA[0][c]?.text ?? '').trim().toUpperCase();
		const pickB = (blockB[0][c]?.text ?? '').trim().toUpperCase();
		const slot = pickA || pickB;
		const sA1 = parseOddt6Score(blockA[0][c + 1]?.text);
		const sB1 = parseOddt6Score(blockB[0][c + 1]?.text);
		if (!SLOT_REGEX.test(slot) || (sA1 === undefined && sB1 === undefined)) continue;

		const sA2 = parseOddt6Score(blockA[1][c + 1]?.text);
		const sB2 = parseOddt6Score(blockB[1][c + 1]?.text);
		const totA = (sA1 ?? 0) + (sA2 ?? 0);
		const totB = (sB1 ?? 0) + (sB2 ?? 0);
		const pickedBy = resolveOddt6Picker(slot, pickA, pickB);
		const playerScoresA = collectSidePlayerScores(pA1, sA1, pA2, sA2);
		const playerScoresB = collectSidePlayerScores(pB1, sB1, pB2, sB2);

		maps.push({
			slot,
			...(pickedBy ? { pickedBy } : {}),
			scoreA: totA,
			scoreB: totB,
			...(totA !== totB ? { winner: totA > totB ? 'A' : 'B' } : {}),
			...(playerScoresA.length > 0 ? { playerScoresA } : {}),
			...(playerScoresB.length > 0 ? { playerScoresB } : {})
		});
	}

	return maps;
}

function classifyOddt6Round(
	currentSection: string,
	sectionMatchIndex: number,
	r: number
): { round: string; bracket: TournamentMatch['bracket'] } {
	if (/^3rd\s*place$/i.test(currentSection)) {
		return { round: 'Losers Finals', bracket: 'lower' };
	}
	if (/^round of 16$/i.test(currentSection) && sectionMatchIndex >= 8) {
		return { round: 'Losers Round 1', bracket: 'lower' };
	}
	if (/^quarter\s*final$/i.test(currentSection) && sectionMatchIndex >= 4) {
		return { round: 'Losers Quarterfinals', bracket: 'lower' };
	}
	if (/^semi\s*final$/i.test(currentSection) && sectionMatchIndex >= 4) {
		return { round: 'Losers Round 4', bracket: 'lower' };
	}
	if (/^semi\s*final$/i.test(currentSection) && sectionMatchIndex >= 2) {
		return { round: 'Losers Round 3', bracket: 'lower' };
	}
	if (/^final$/i.test(currentSection) && (r >= 199 || sectionMatchIndex >= 1)) {
		return { round: 'Losers Semifinals', bracket: 'lower' };
	}
	return inferBracketAndRound(undefined, currentSection);
}

function parseOddt6Ban(row: Grid[number], col: number): string[] {
	const value = (row[col]?.text ?? '').trim().toUpperCase();
	return SLOT_REGEX.test(value) ? [value] : [];
}

function parseOddt6Matches(grid: Grid): TournamentMatch[] {
	const matches: TournamentMatch[] = [];
	let currentSection = 'Qualifiers';
	let sectionMatchIndex = 0;

	for (let r = 0; r < grid.length - 3; r++) {
		const heading = detectOddt6SectionHeading(grid[r]);
		if (heading) {
			currentSection = heading;
			sectionMatchIndex = 0;
			continue;
		}
		if (/^team$/i.test(grid[r][3]?.text ?? '') && /^player$/i.test(grid[r][4]?.text ?? '')) {
			continue;
		}

		const teamA = (grid[r][3]?.text ?? '').trim();
		const pA1 = (grid[r][4]?.text ?? '').trim();
		const teamB = (grid[r + 2][3]?.text ?? '').trim();
		const pB1 = (grid[r + 2][4]?.text ?? '').trim();
		if (!teamA || !pA1 || !teamB || !pB1) continue;

		const blockA = [grid[r], grid[r + 1]];
		const blockB = [grid[r + 2], grid[r + 3]];
		const result = findOddt6ResultScores(blockA, blockB);
		if (!result) continue;

		const banCol = result.resCol - 1;
		const maps = parseOddt6Maps(blockA, blockB, banCol, pA1, pB1);
		const banA = parseOddt6Ban(blockA[0], banCol);
		const banB = parseOddt6Ban(blockB[0], banCol);
		const info = classifyOddt6Round(currentSection, sectionMatchIndex++, r);
		const isWbd =
			maps.length === 0 &&
			(result.scoreA + result.scoreB === 1 || (result.scoreA === 0 && result.scoreB === 0));

		matches.push({
			id: `M-${matches.length + 1}`,
			round: info.round,
			bracket: info.bracket,
			date: blockA[1][1]?.text.trim() || undefined,
			teamA,
			teamB,
			scoreA: result.scoreA,
			scoreB: result.scoreB,
			...(banA.length > 0 ? { bansA: banA } : {}),
			...(banB.length > 0 ? { bansB: banB } : {}),
			...(maps.length > 0 ? { maps } : {}),
			...(isWbd ? { resultType: 'wbd' as const } : {})
		});

		r += 3;
	}

	return matches;
}

export const oddt06: EditionImporter = {
	meta,
	async parse() {
		const sheetUrl = `https://docs.google.com/spreadsheets/d/${meta.sheetId}/edit?usp=sharing`;
		const tabs = await fetchSpreadsheetTabs(meta.sheetId);
		const infoTab = tabs.find((t) => /info|rule/i.test(t.name));
		const standingTab = tabs.find((t) => /standing|team/i.test(t.name)) ?? tabs[0];
		const poolTab = tabs.find((t) => /map\s*pool/i.test(t.name));
		const matchTab = tabs.find((t) => /match/i.test(t.name));

		const info = infoTab
			? parseInfoGrid(await fetchSheetGrid(meta.sheetId, infoTab.gid), sheetUrl)
			: { links: { sheet: sheetUrl }, rules: undefined, infoStaff: [] };
		const pool = poolTab
			? parseMappoolGrid(await fetchSheetGrid(meta.sheetId, poolTab.gid))
			: { mappools: [], tiebreakerSetId: undefined };
		const matches = matchTab
			? parseOddt6Matches(await fetchSheetGrid(meta.sheetId, matchTab.gid))
			: [];
		const rawStandings = standingTab
			? parseTeamStandingsGrid(await fetchSheetGrid(meta.sheetId, standingTab.gid), true)
			: [];
		// ODDT-6 Match Schedule + Result uses `(crab)t4y0727(crab)` in Team + Standing vs `t4y0727` in matches
		const standings = derivePlacementsFromMatches(
			rawStandings.map((s) =>
				s.teamName?.includes('(crab)t4y0727(crab)') ? { ...s, teamName: 't4y0727' } : s
			),
			matches
		);

		return {
			links: info.links,
			rules: info.rules,
			staff: info.infoStaff,
			standings,
			mappools: pool.mappools,
			...(pool.tiebreakerSetId ? { tiebreakerSetId: pool.tiebreakerSetId } : {}),
			matches
		};
	}
};
