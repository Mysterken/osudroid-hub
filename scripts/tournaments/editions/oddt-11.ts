import type { TournamentMatch } from '../../../src/lib/models/tournament.ts';
import { parseStandardTabsEdition, SLOT_REGEX } from '../parsers/shared.ts';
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

function enrichMatchesFromResultSheet(matches: TournamentMatch[], grid: Grid): TournamentMatch[] {
	const pairMap = new Map<
		string,
		{
			bansA: string[];
			bansB: string[];
			picksA: string[];
			picksB: string[];
			maps: NonNullable<TournamentMatch['maps']>;
		}
	>();

	const normPlayer = (name: string) =>
		name
			.trim()
			.toLowerCase()
			.replace(/^roselia_aizawa$/, 'rosalie_aizawa');

	const parseScoreCell = (s?: string): number | undefined => {
		const raw = (s ?? '').replace(/\([^)]*\)/g, '').replace(/[^\d]/g, '');
		return raw ? Number(raw) : undefined;
	};

	for (let r = 0; r < grid.length - 4; r++) {
		const c1 = (grid[r][1]?.text ?? '').trim();
		if (!/\bmatch\s+\d+/i.test(c1)) continue;

		const rowA = grid[r];
		const rowB = grid[r + 4];
		const playerA = (rowA[3]?.text ?? '').trim();
		const playerB = (rowB?.[3]?.text ?? '').trim();
		if (!playerA || !playerB) continue;

		const banA = SLOT_REGEX.test((rowA[5]?.text ?? '').trim().toUpperCase())
			? [rowA[5].text.trim().toUpperCase()]
			: [];
		const banB = SLOT_REGEX.test((rowB[5]?.text ?? '').trim().toUpperCase())
			? [rowB[5].text.trim().toUpperCase()]
			: [];
		const picksA: string[] = [];
		const picksB: string[] = [];
		const maps: NonNullable<TournamentMatch['maps']> = [];

		for (let c = 7; c < Math.min(rowA.length, 25); c += 2) {
			const sA = parseScoreCell(rowA[c]?.text);
			const sB = parseScoreCell(rowB[c]?.text);
			if (sA === undefined && sB === undefined) continue;

			const pickDir = (grid[r + 2]?.[c]?.text ?? '').trim().toUpperCase();
			const rawSlotCand = (grid[r + 2]?.[c + 1]?.text ?? '').trim().toUpperCase();
			const slotCand = SLOT_REGEX.test(rawSlotCand) ? rawSlotCand : pickDir === 'TB' ? 'TB' : '';
			if (!SLOT_REGEX.test(slotCand) && Math.max(sA ?? 0, sB ?? 0) < 100) continue;
			let pickedBy: 'A' | 'B' | 'TB' | undefined;
			if (SLOT_REGEX.test(slotCand)) {
				if (slotCand === 'TB') pickedBy = 'TB';
				else if (pickDir === '▲') {
					picksA.push(slotCand);
					pickedBy = 'A';
				} else if (pickDir === '▼') {
					picksB.push(slotCand);
					pickedBy = 'B';
				}
			}

			maps.push({
				...(SLOT_REGEX.test(slotCand) ? { slot: slotCand } : {}),
				...(pickedBy ? { pickedBy } : {}),
				scoreA: sA ?? 0,
				scoreB: sB ?? 0,
				...(sA !== sB ? { winner: (sA ?? 0) > (sB ?? 0) ? 'A' : 'B' } : {})
			});
		}

		const key = `${normPlayer(playerA)}::${normPlayer(playerB)}`;
		pairMap.set(key, { bansA: banA, bansB: banB, picksA, picksB, maps });
	}

	return matches.map((m) => {
		const kDirect = `${normPlayer(m.teamA)}::${normPlayer(m.teamB)}`;
		const direct = pairMap.get(kDirect);
		if (direct) {
			return {
				...m,
				...(direct.bansA.length > 0 ? { bansA: direct.bansA } : {}),
				...(direct.bansB.length > 0 ? { bansB: direct.bansB } : {}),
				...(direct.picksA.length > 0 ? { picksA: direct.picksA } : {}),
				...(direct.picksB.length > 0 ? { picksB: direct.picksB } : {}),
				...(direct.maps.length > 0 ? { maps: direct.maps } : {})
			};
		}
		const kReversed = `${normPlayer(m.teamB)}::${normPlayer(m.teamA)}`;
		const reversed = pairMap.get(kReversed);
		if (reversed) {
			return {
				...m,
				...(reversed.bansB.length > 0 ? { bansA: reversed.bansB } : {}),
				...(reversed.bansA.length > 0 ? { bansB: reversed.bansA } : {}),
				...(reversed.picksB.length > 0 ? { picksA: reversed.picksB } : {}),
				...(reversed.picksA.length > 0 ? { picksB: reversed.picksA } : {}),
				...(reversed.maps.length > 0
					? {
							maps: reversed.maps.map((mp) => ({
								...(mp.slot ? { slot: mp.slot } : {}),
								...(mp.pickedBy
									? {
											pickedBy: mp.pickedBy === 'A' ? 'B' : mp.pickedBy === 'B' ? 'A' : mp.pickedBy
										}
									: {}),
								scoreA: mp.scoreB,
								scoreB: mp.scoreA,
								...(mp.winner ? { winner: mp.winner === 'A' ? 'B' : 'A' } : {})
							}))
						}
					: {})
			};
		}
		return m;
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
		return base;
	}
};
