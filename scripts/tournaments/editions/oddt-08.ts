import {
	parseInfoGrid,
	parseMappoolGrid,
	parseStackedMatchesGrid,
	parseTeamStandingsGrid
} from '../parsers/shared.ts';
import { fetchSheetGrid, fetchSpreadsheetTabs } from '../sheetClient.ts';
import type { ArchiveManifestEntry, EditionImporter } from '../types.ts';

const meta: ArchiveManifestEntry = {
	edition: 8,
	slug: 'oddt-8',
	shortName: 'ODDT 8',
	name: 'osu!droid 8th Discord Tournament',
	year: 2020,
	startDate: '2019-12-28',
	endDate: '2020-02-22',
	sheetId: '1e6lsGpHfp57EIKRyWxQJ-AhabVrDmVJk--QTL85iw3c',
	format: '2v2'
};

export const oddt08: EditionImporter = {
	meta,
	async parse() {
		const sheetUrl = `https://docs.google.com/spreadsheets/d/${meta.sheetId}/edit?usp=sharing`;
		const tabs = await fetchSpreadsheetTabs(meta.sheetId);
		const infoTab = tabs.find((t) => /info|rule/i.test(t.name)) ?? tabs[0];
		const teamsTab = tabs.find((t) => /^teams$/i.test(t.name));
		const poolTab = tabs.find((t) => /map\s*pool/i.test(t.name));
		const matchTab = tabs.find((t) => /schedule\s*\+\s*result/i.test(t.name));

		const info = parseInfoGrid(await fetchSheetGrid(meta.sheetId, infoTab.gid), sheetUrl);
		const standings = teamsTab
			? parseTeamStandingsGrid(await fetchSheetGrid(meta.sheetId, teamsTab.gid), true)
			: [];
		const pool = poolTab
			? parseMappoolGrid(await fetchSheetGrid(meta.sheetId, poolTab.gid))
			: { mappools: [], tiebreakerSetId: undefined };
		const matches = matchTab
			? parseStackedMatchesGrid(await fetchSheetGrid(meta.sheetId, matchTab.gid), {
					rowsPerSide: 2
				})
			: [];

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
