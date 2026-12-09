import {
	parseInfoGrid,
	parseMappoolGrid,
	parseStackedMatchesGrid,
	parseTeamStandingsGrid
} from '../parsers/shared.ts';
import { fetchSheetGrid, fetchSpreadsheetTabs } from '../sheetClient.ts';
import type { ArchiveManifestEntry, EditionImporter } from '../types.ts';

const meta: ArchiveManifestEntry = {
	edition: 7,
	slug: 'oddt-7',
	shortName: 'ODDT 7',
	name: 'osu!droid 7th Discord Tournament',
	year: 2019,
	startDate: '2019-07-13',
	endDate: '2019-08-24',
	sheetId: '1M29thizNPpFgojVbCznQ9zo2Yvug7WRtRJWOvZ6jnn4',
	format: '1v1'
};

export const oddt07: EditionImporter = {
	meta,
	async parse() {
		const sheetUrl = `https://docs.google.com/spreadsheets/d/${meta.sheetId}/edit?usp=sharing`;
		const tabs = await fetchSpreadsheetTabs(meta.sheetId);
		const infoTab = tabs.find((t) => /info|rule/i.test(t.name)) ?? tabs[0];
		const playerTab = tabs.find((t) => /registered player|player/i.test(t.name));
		const poolTab = tabs.find((t) => /map\s*pool/i.test(t.name));
		const matchTab = tabs.find((t) => /schedule\s*\+\s*result/i.test(t.name));

		const info = parseInfoGrid(await fetchSheetGrid(meta.sheetId, infoTab.gid), sheetUrl);
		const standings = playerTab
			? parseTeamStandingsGrid(await fetchSheetGrid(meta.sheetId, playerTab.gid), false)
			: [];
		const pool = poolTab
			? parseMappoolGrid(await fetchSheetGrid(meta.sheetId, poolTab.gid))
			: { mappools: [], tiebreakerSetId: undefined };
		const rawMatches = matchTab
			? parseStackedMatchesGrid(await fetchSheetGrid(meta.sheetId, matchTab.gid), {
					rowsPerSide: 1
				})
			: [];
		// FINA-2 is the 3rd-place playoff between the two Semifinal losers
		const matches = rawMatches.map((m) =>
			m.id === 'FINA-2' ? { ...m, round: '3rd Place Match', bracket: 'lower' as const } : m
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
