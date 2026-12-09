import type { TournamentMatch } from '../../../src/lib/models/tournament.ts';
import {
	parseInfoGrid,
	parseMappoolGrid,
	parseQualifiersGrid,
	parseStackedMatchesGrid,
	parseTeamStandingsGrid
} from '../parsers/shared.ts';
import { fetchSheetGrid, fetchSpreadsheetTabs } from '../sheetClient.ts';
import type { ArchiveManifestEntry, EditionImporter, Grid } from '../types.ts';

const meta: ArchiveManifestEntry = {
	edition: 9,
	slug: 'oddt-9',
	shortName: 'ODDT 9',
	name: 'osu!droid 9th Discord Tournament',
	year: 2020,
	startDate: '2020-08-01',
	endDate: '2020-09-27',
	sheetId: '1q9GPo2Hp3L3mshhBFY9KiljWY8WLvMWqbpbPI4VYOnk',
	format: '1v1'
};

interface BracketGroupSpec {
	idCol: number;
	nameCol: number;
	scoreCol: number;
	prefix: string;
	round: string;
	bracket: TournamentMatch['bracket'];
}

const UPPER_GROUPS: BracketGroupSpec[] = [
	{ idCol: 1, nameCol: 2, scoreCol: 3, prefix: 'PO', round: 'Play-Off', bracket: 'upper' },
	{ idCol: 5, nameCol: 6, scoreCol: 7, prefix: 'R64', round: 'Round of 64', bracket: 'upper' },
	{ idCol: 9, nameCol: 10, scoreCol: 11, prefix: 'R32', round: 'Round of 32', bracket: 'upper' },
	{ idCol: 13, nameCol: 14, scoreCol: 15, prefix: 'RO16', round: 'Round of 16', bracket: 'upper' },
	{ idCol: 17, nameCol: 18, scoreCol: 19, prefix: 'QF', round: 'Quarterfinals', bracket: 'upper' },
	{ idCol: 21, nameCol: 22, scoreCol: 23, prefix: 'SF', round: 'Semifinals', bracket: 'upper' },
	{ idCol: 29, nameCol: 30, scoreCol: 31, prefix: 'F', round: 'Finals', bracket: 'upper' },
	{
		idCol: 37,
		nameCol: 38,
		scoreCol: 39,
		prefix: 'GF',
		round: 'Grand Finals',
		bracket: 'grand_finals'
	}
];

const LOWER_GROUPS: BracketGroupSpec[] = [
	{
		idCol: 13,
		nameCol: 14,
		scoreCol: 15,
		prefix: 'LR1',
		round: 'Losers Round 1',
		bracket: 'lower'
	},
	{
		idCol: 17,
		nameCol: 18,
		scoreCol: 19,
		prefix: 'LR2',
		round: 'Losers Round 2',
		bracket: 'lower'
	},
	{
		idCol: 21,
		nameCol: 22,
		scoreCol: 23,
		prefix: 'LR3',
		round: 'Losers Round 3',
		bracket: 'lower'
	},
	{
		idCol: 25,
		nameCol: 26,
		scoreCol: 27,
		prefix: 'LR4',
		round: 'Losers Round 4',
		bracket: 'lower'
	},
	{
		idCol: 29,
		nameCol: 30,
		scoreCol: 31,
		prefix: 'LSF',
		round: 'Losers Semifinals',
		bracket: 'lower'
	},
	{ idCol: 33, nameCol: 34, scoreCol: 35, prefix: 'LF', round: 'Losers Finals', bracket: 'lower' }
];

function parseOddt9BracketGrid(grid: Grid): TournamentMatch[] {
	const matches: TournamentMatch[] = [];
	const usedIds = new Set<string>();

	const parseRegion = (rStart: number, rEnd: number, groups: BracketGroupSpec[]) => {
		for (const grp of groups) {
			for (let r = rStart; r < Math.min(rEnd, grid.length - 1); r++) {
				const rawId = (grid[r][grp.idCol]?.text ?? '').trim();
				if (!/^(?:M|L)\d*$/i.test(rawId)) continue;

				const teamA = (grid[r][grp.nameCol]?.text ?? '').trim();
				const teamB = (grid[r + 1]?.[grp.nameCol]?.text ?? '').trim();
				if (
					!teamA ||
					!teamB ||
					/^(?:winner|loser)\s+of\b/i.test(teamA) ||
					/^(?:winner|loser)\s+of\b/i.test(teamB)
				) {
					continue;
				}

				const sAStr = (grid[r][grp.scoreCol]?.text ?? '').trim();
				const sBStr = (grid[r + 1]?.[grp.scoreCol]?.text ?? '').trim();
				if (!/^\d+$/.test(sAStr) || !/^\d+$/.test(sBStr)) continue;

				let matchId = `${grp.prefix}-${rawId.toUpperCase()}`;
				if (usedIds.has(matchId)) {
					let seq = 2;
					while (usedIds.has(`${matchId}-${seq}`)) seq++;
					matchId = `${matchId}-${seq}`;
				}
				usedIds.add(matchId);

				const scoreA = Number(sAStr);
				const scoreB = Number(sBStr);

				matches.push({
					id: matchId,
					round: grp.round,
					bracket: grp.bracket,
					teamA,
					teamB,
					scoreA,
					scoreB
				});
			}
		}
	};

	parseRegion(2, 99, UPPER_GROUPS);
	parseRegion(99, grid.length, LOWER_GROUPS);
	return matches;
}

function normPlayerKey(name: string): string {
	return name
		.trim()
		.toLowerCase()
		.replace(/^miko_lino$/, 'miko_iino')
		.replace(/^nekulau$/, 'nekulau');
}

function enrichBracketWithSchedule(
	bracketMatches: TournamentMatch[],
	scheduleMatches: TournamentMatch[]
): TournamentMatch[] {
	const pairMap = new Map<string, TournamentMatch[]>();
	for (const sm of scheduleMatches) {
		const k = `${normPlayerKey(sm.teamA)}::${normPlayerKey(sm.teamB)}`;
		const list = pairMap.get(k) ?? [];
		list.push(sm);
		pairMap.set(k, list);
	}

	const swapMap = (m: NonNullable<TournamentMatch['maps']>[number]) => ({
		...m,
		pickedBy:
			m.pickedBy === 'A' ? ('B' as const) : m.pickedBy === 'B' ? ('A' as const) : m.pickedBy,
		scoreA: m.scoreB,
		scoreB: m.scoreA,
		winner: m.winner === 'A' ? ('B' as const) : m.winner === 'B' ? ('A' as const) : m.winner,
		...(m.playerScoresB ? { playerScoresA: m.playerScoresB } : {}),
		...(m.playerScoresA ? { playerScoresB: m.playerScoresA } : {})
	});

	return bracketMatches.map((bm) => {
		const kDirect = `${normPlayerKey(bm.teamA)}::${normPlayerKey(bm.teamB)}`;
		const kRev = `${normPlayerKey(bm.teamB)}::${normPlayerKey(bm.teamA)}`;
		const directMatch = pairMap.get(kDirect)?.shift();
		const revMatch = directMatch ? undefined : pairMap.get(kRev)?.shift();
		const candidate = directMatch ?? revMatch;
		const isReversed = Boolean(revMatch);

		if (!candidate) {
			if (bm.scoreA + bm.scoreB === 1) {
				return { ...bm, resultType: 'wbd' as const };
			}
			return bm;
		}

		const swappedMaps = isReversed && candidate.maps ? candidate.maps.map(swapMap) : candidate.maps;

		return {
			...bm,
			...(candidate.date ? { date: candidate.date } : {}),
			...(candidate.referee ? { referee: candidate.referee } : {}),
			...(isReversed
				? { bansA: candidate.bansB, bansB: candidate.bansA }
				: { bansA: candidate.bansA, bansB: candidate.bansB }),
			...(swappedMaps?.length ? { maps: swappedMaps } : {}),
			...(candidate.resultType ? { resultType: candidate.resultType } : {})
		};
	});
}

export const oddt09: EditionImporter = {
	meta,
	async parse() {
		const sheetUrl = `https://docs.google.com/spreadsheets/d/${meta.sheetId}/edit?usp=sharing`;
		const tabs = await fetchSpreadsheetTabs(meta.sheetId);
		const infoTab = tabs.find((t) => /info|rule/i.test(t.name)) ?? tabs[0];
		const playerTab = tabs.find((t) => /^players$/i.test(t.name));
		const poolTab = tabs.find((t) => /map\s*pool/i.test(t.name));
		const bracketTab = tabs.find((t) => /^bracket$/i.test(t.name));
		const matchTab = tabs.find((t) => /schedule\s*\+\s*result/i.test(t.name));
		const qualsTab = tabs.find((t) => /qualifier result/i.test(t.name));

		const info = parseInfoGrid(await fetchSheetGrid(meta.sheetId, infoTab.gid), sheetUrl);
		const standings = playerTab
			? parseTeamStandingsGrid(await fetchSheetGrid(meta.sheetId, playerTab.gid), false)
			: [];
		const pool = poolTab
			? parseMappoolGrid(await fetchSheetGrid(meta.sheetId, poolTab.gid))
			: { mappools: [], tiebreakerSetId: undefined };
		const bracketMatches = bracketTab
			? parseOddt9BracketGrid(await fetchSheetGrid(meta.sheetId, bracketTab.gid))
			: [];
		const scheduleMatches = matchTab
			? parseStackedMatchesGrid(await fetchSheetGrid(meta.sheetId, matchTab.gid), {
					rowsPerSide: 1
				})
			: [];
		const matches =
			bracketMatches.length > 0
				? enrichBracketWithSchedule(bracketMatches, scheduleMatches)
				: scheduleMatches;
		const qualifiers = qualsTab
			? parseQualifiersGrid(await fetchSheetGrid(meta.sheetId, qualsTab.gid))
			: [];

		return {
			links: info.links,
			rules: info.rules,
			staff: info.infoStaff,
			standings,
			mappools: pool.mappools,
			...(pool.tiebreakerSetId ? { tiebreakerSetId: pool.tiebreakerSetId } : {}),
			matches,
			qualifiers
		};
	}
};
