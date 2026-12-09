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

function parseOddt6Matches(grid: Grid): TournamentMatch[] {
	const matches: TournamentMatch[] = [];
	let currentSection = 'Qualifiers';
	let sectionMatchIndex = 0;

	const toScore = (s?: string): number | undefined => {
		const raw = (s ?? '').replace(/,/g, '').trim();
		if (!raw) return undefined;
		if (/^failed$/i.test(raw)) return 0;
		return /^\d+$/.test(raw) ? Number(raw) : undefined;
	};

	for (let r = 0; r < grid.length - 3; r++) {
		const joined = grid[r]
			.map((c) => c.text.trim())
			.join(' ')
			.toUpperCase();
		const isThirdPlace = /\b3RD\s*PLACE\b/.test(joined) && !grid[r][4]?.text.trim();
		const heading = isThirdPlace
			? '3RD PLACE'
			: ROUND_HEADINGS.find((h) => joined.includes(h) && !grid[r][4]?.text.trim());
		if (heading) {
			currentSection = grid[r].find((c) => c.text.trim())?.text.trim() ?? heading;
			sectionMatchIndex = 0;
			continue;
		}

		// Header row: Time | Local | Team | Player | Pick ...
		if (/^team$/i.test(grid[r][3]?.text ?? '') && /^player$/i.test(grid[r][4]?.text ?? '')) {
			continue;
		}

		// 4-row team match block: row r col 3 = Team A, row r+2 col 3 = Team B
		const teamA = (grid[r][3]?.text ?? '').trim();
		const pA1 = (grid[r][4]?.text ?? '').trim();
		const teamB = (grid[r + 2][3]?.text ?? '').trim();
		const pB1 = (grid[r + 2][4]?.text ?? '').trim();
		if (!teamA || !pA1 || !teamB || !pB1) continue;

		const blockA = [grid[r], grid[r + 1]];
		const blockB = [grid[r + 2], grid[r + 3]];

		const findInBlock = (rows: Grid, col: number) => {
			for (const sr of rows) {
				const v = (sr[col]?.text ?? '').trim();
				if (/^\d{1,2}$/.test(v)) return Number(v);
			}
			return Number.NaN;
		};

		let resCol = -1;
		let scoreA = Number.NaN;
		let scoreB = Number.NaN;
		for (const colCand of [32, 28, 24, 20]) {
			const a = findInBlock(blockA, colCand);
			const b = findInBlock(blockB, colCand);
			if (Number.isFinite(a) && Number.isFinite(b)) {
				resCol = colCand;
				scoreA = a;
				scoreB = b;
				break;
			}
		}
		if (resCol === -1 || !Number.isFinite(scoreA) || !Number.isFinite(scoreB)) continue;

		const banCol = resCol - 1;
		const pA2 = (blockA[1][4]?.text ?? '').trim();
		const pB2 = (blockB[1][4]?.text ?? '').trim();
		const maps: NonNullable<TournamentMatch['maps']> = [];
		for (let c = 5; c < banCol; c += 2) {
			const pickA = (blockA[0][c]?.text ?? '').trim().toUpperCase();
			const pickB = (blockB[0][c]?.text ?? '').trim().toUpperCase();
			const slot = pickA || pickB;
			const sA1 = toScore(blockA[0][c + 1]?.text);
			const sA2 = toScore(blockA[1][c + 1]?.text);
			const sB1 = toScore(blockB[0][c + 1]?.text);
			const sB2 = toScore(blockB[1][c + 1]?.text);
			if (SLOT_REGEX.test(slot) && (sA1 !== undefined || sB1 !== undefined)) {
				const totA = (sA1 ?? 0) + (sA2 ?? 0);
				const totB = (sB1 ?? 0) + (sB2 ?? 0);
				const pickedBy =
					slot === 'TB'
						? ('TB' as const)
						: SLOT_REGEX.test(pickA)
							? ('A' as const)
							: SLOT_REGEX.test(pickB)
								? ('B' as const)
								: undefined;
				const playerScoresA = [
					{ username: pA1, score: sA1 },
					{ username: pA2, score: sA2 }
				].filter(
					(e): e is { username: string; score: number } =>
						Boolean(e.username) && e.score !== undefined
				);
				const playerScoresB = [
					{ username: pB1, score: sB1 },
					{ username: pB2, score: sB2 }
				].filter(
					(e): e is { username: string; score: number } =>
						Boolean(e.username) && e.score !== undefined
				);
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
		}

		const banA = SLOT_REGEX.test((blockA[0][banCol]?.text ?? '').trim().toUpperCase())
			? [blockA[0][banCol].text.trim().toUpperCase()]
			: [];
		const banB = SLOT_REGEX.test((blockB[0][banCol]?.text ?? '').trim().toUpperCase())
			? [blockB[0][banCol].text.trim().toUpperCase()]
			: [];
		const isBronze = /^3rd\s*place$/i.test(currentSection);
		let info: { round: string; bracket: TournamentMatch['bracket'] };
		if (isBronze) {
			info = { round: 'Losers Finals', bracket: 'lower' };
		} else if (/^round of 16$/i.test(currentSection) && sectionMatchIndex >= 8) {
			info = { round: 'Losers Round 1', bracket: 'lower' };
		} else if (/^quarter\s*final$/i.test(currentSection) && sectionMatchIndex >= 4) {
			info = { round: 'Losers Quarterfinals', bracket: 'lower' };
		} else if (/^semi\s*final$/i.test(currentSection) && sectionMatchIndex >= 4) {
			info = { round: 'Losers Round 4', bracket: 'lower' };
		} else if (/^semi\s*final$/i.test(currentSection) && sectionMatchIndex >= 2) {
			info = { round: 'Losers Round 3', bracket: 'lower' };
		} else if (/^final$/i.test(currentSection) && (r >= 199 || sectionMatchIndex >= 1)) {
			info = { round: 'Losers Semifinals', bracket: 'lower' };
		} else {
			info = inferBracketAndRound(undefined, currentSection);
		}
		sectionMatchIndex++;

		const resultType =
			maps.length === 0 && (scoreA + scoreB === 1 || (scoreA === 0 && scoreB === 0))
				? ('wbd' as const)
				: undefined;

		matches.push({
			id: `M-${matches.length + 1}`,
			round: info.round,
			bracket: info.bracket,
			date: blockA[1][1]?.text.trim() || undefined,
			teamA,
			teamB,
			scoreA,
			scoreB,
			...(banA.length > 0 ? { bansA: banA } : {}),
			...(banB.length > 0 ? { bansB: banB } : {}),
			...(maps.length > 0 ? { maps } : {}),
			...(resultType ? { resultType } : {})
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
