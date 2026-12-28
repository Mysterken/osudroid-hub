import type { TournamentMatch } from '../../../src/lib/models/tournament.ts';
import { parseBlockResultsGrid } from '../parsers/blockResults.ts';
import { compact, parseStandardTabsEdition, SLOT_REGEX } from '../parsers/shared.ts';
import { fetchSheetGrid, fetchSpreadsheetTabs } from '../sheetClient.ts';
import type { ArchiveManifestEntry, EditionImporter, Grid } from '../types.ts';

const meta: ArchiveManifestEntry = {
	edition: 11,
	slug: 'oddt-11',
	shortName: 'ODDT 11',
	name: 'osu!droid 11th Discord Tournament',
	year: 2021,
	startDate: '2021-07-24',
	endDate: '2021-09-12',
	sheetId: '1rs-Cm1rQp7fW_C0MyeEKiUGS1raJGzJmiz6Py29N3pg',
	format: '1v1'
};

const FIRST_ROUND = { round: '1st Round', poolRound: 'Round of 64', idPrefix: '1STR-' };

type Oddt11MatchDetail = {
	bansA: string[];
	bansB: string[];
	picksA: string[];
	picksB: string[];
	maps: NonNullable<TournamentMatch['maps']>;
};

function normOddt11Player(name: string): string {
	return name
		.trim()
		.toLowerCase()
		.replace(/^roselia_aizawa$/, 'rosalie_aizawa');
}

function parseOddt11ScoreCell(s?: string): number | undefined {
	const raw = (s ?? '').replace(/\([^)]*\)/g, '').replace(/[^\d]/g, '');
	return raw ? Number(raw) : undefined;
}

function parseSlotBan(raw?: string): string[] {
	const value = (raw ?? '').trim().toUpperCase();
	return SLOT_REGEX.test(value) ? [value] : [];
}

function resolveOddt11Pick(
	slotCand: string,
	pickDir: string,
	picksA: string[],
	picksB: string[]
): 'A' | 'B' | 'TB' | undefined {
	if (!SLOT_REGEX.test(slotCand)) return undefined;
	if (slotCand === 'TB') return 'TB';
	if (pickDir === '▲') {
		picksA.push(slotCand);
		return 'A';
	}
	if (pickDir === '▼') {
		picksB.push(slotCand);
		return 'B';
	}
	return undefined;
}

function parseOddt11MapColumn(
	grid: Grid,
	r: number,
	c: number,
	picksA: string[],
	picksB: string[]
): NonNullable<TournamentMatch['maps']>[number] | null {
	const sA = parseOddt11ScoreCell(grid[r][c]?.text);
	const sB = parseOddt11ScoreCell(grid[r + 4][c]?.text);
	if (sA === undefined && sB === undefined) return null;

	const pickDir = (grid[r + 2]?.[c]?.text ?? '').trim().toUpperCase();
	const rawSlotCand = (grid[r + 2]?.[c + 1]?.text ?? '').trim().toUpperCase();
	const slotCand = SLOT_REGEX.test(rawSlotCand) ? rawSlotCand : pickDir === 'TB' ? 'TB' : '';
	const hasValidSlot = SLOT_REGEX.test(slotCand);
	if (!hasValidSlot && Math.max(sA ?? 0, sB ?? 0) < 100) return null;

	const scoreA = sA ?? 0;
	const scoreB = sB ?? 0;
	const pickedBy = resolveOddt11Pick(slotCand, pickDir, picksA, picksB);
	const winner =
		scoreA !== scoreB ? (scoreA > scoreB ? ('A' as const) : ('B' as const)) : undefined;

	return compact({
		slot: hasValidSlot ? slotCand : undefined,
		pickedBy,
		scoreA,
		scoreB,
		winner
	});
}

function buildOddt11PairMap(grid: Grid): Map<string, Oddt11MatchDetail> {
	const pairMap = new Map<string, Oddt11MatchDetail>();

	for (let r = 0; r < grid.length - 4; r++) {
		const c1 = (grid[r][1]?.text ?? '').trim();
		if (!/\bmatch\s+\d+/i.test(c1)) continue;

		const rowA = grid[r];
		const rowB = grid[r + 4];
		const playerA = (rowA[3]?.text ?? '').trim();
		const playerB = (rowB?.[3]?.text ?? '').trim();
		if (!playerA || !playerB) continue;

		const picksA: string[] = [];
		const picksB: string[] = [];
		const maps: NonNullable<TournamentMatch['maps']> = [];

		for (let c = 7; c < Math.min(rowA.length, 25); c += 2) {
			const map = parseOddt11MapColumn(grid, r, c, picksA, picksB);
			if (map) maps.push(map);
		}

		const key = `${normOddt11Player(playerA)}::${normOddt11Player(playerB)}`;
		pairMap.set(key, {
			bansA: parseSlotBan(rowA[5]?.text),
			bansB: parseSlotBan(rowB[5]?.text),
			picksA,
			picksB,
			maps
		});
	}

	return pairMap;
}

function flipOddt11Detail(detail: Oddt11MatchDetail): Oddt11MatchDetail {
	return {
		bansA: detail.bansB,
		bansB: detail.bansA,
		picksA: detail.picksB,
		picksB: detail.picksA,
		maps: detail.maps.map((mp) => ({
			...(mp.slot ? { slot: mp.slot } : {}),
			...(mp.pickedBy
				? { pickedBy: mp.pickedBy === 'A' ? 'B' : mp.pickedBy === 'B' ? 'A' : mp.pickedBy }
				: {}),
			scoreA: mp.scoreB,
			scoreB: mp.scoreA,
			...(mp.winner ? { winner: mp.winner === 'A' ? 'B' : 'A' } : {})
		}))
	};
}

function applyOddt11Detail(m: TournamentMatch, detail: Oddt11MatchDetail): TournamentMatch {
	return {
		...m,
		...(detail.bansA.length > 0 ? { bansA: detail.bansA } : {}),
		...(detail.bansB.length > 0 ? { bansB: detail.bansB } : {}),
		...(detail.picksA.length > 0 ? { picksA: detail.picksA } : {}),
		...(detail.picksB.length > 0 ? { picksB: detail.picksB } : {}),
		...(detail.maps.length > 0 ? { maps: detail.maps } : {})
	};
}

function enrichMatchesFromResultSheet(matches: TournamentMatch[], grid: Grid): TournamentMatch[] {
	const pairMap = buildOddt11PairMap(grid);

	return matches.map((m) => {
		const direct = pairMap.get(`${normOddt11Player(m.teamA)}::${normOddt11Player(m.teamB)}`);
		if (direct) return applyOddt11Detail(m, direct);

		const reversed = pairMap.get(`${normOddt11Player(m.teamB)}::${normOddt11Player(m.teamA)}`);
		return reversed ? applyOddt11Detail(m, flipOddt11Detail(reversed)) : m;
	});
}

export const oddt11: EditionImporter = {
	meta,
	async parse() {
		const base = await parseStandardTabsEdition(meta, { isTeam: false });
		const tabs = await fetchSpreadsheetTabs(meta.sheetId);
		const resultTab = tabs.find((t) => /^match result$/i.test(t.name));
		if (resultTab && base.matches.length > 0) {
			const resultGrid = await fetchSheetGrid(meta.sheetId, resultTab.gid);
			base.matches = enrichMatchesFromResultSheet(base.matches, resultGrid);
		}
		const firstTab = tabs.find((t) => /^1st round$/i.test(t.name));
		if (firstTab) {
			const firstGrid = await fetchSheetGrid(meta.sheetId, firstTab.gid);
			base.matches = [...parseBlockResultsGrid(firstGrid, FIRST_ROUND), ...base.matches];
		}
		return base;
	}
};
