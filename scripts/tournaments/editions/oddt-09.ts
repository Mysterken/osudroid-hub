import {
	parseInfoGrid,
	parseMappoolGrid,
	parseQualifiersGrid,
	parseStackedMatchesGrid,
	parseTeamStandingsGrid
} from '../parsers/shared.ts';
import { fetchSheetGrid, fetchSpreadsheetTabs } from '../sheetClient.ts';
import type { ArchiveManifestEntry, EditionImporter } from '../types.ts';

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

export const oddt09: EditionImporter = {
	meta,
	async parse() {
		const sheetUrl = `https://docs.google.com/spreadsheets/d/${meta.sheetId}/edit?usp=sharing`;
		const tabs = await fetchSpreadsheetTabs(meta.sheetId);
		const infoTab = tabs.find((t) => /info|rule/i.test(t.name)) ?? tabs[0];
		const playerTab = tabs.find((t) => /^players$/i.test(t.name));
		const poolTab = tabs.find((t) => /map\s*pool/i.test(t.name));
		const matchTab = tabs.find((t) => /schedule\s*\+\s*result/i.test(t.name));
		const qualsTab = tabs.find((t) => /qualifier result/i.test(t.name));

		const info = parseInfoGrid(await fetchSheetGrid(meta.sheetId, infoTab.gid), sheetUrl);
		const standings = playerTab
			? parseTeamStandingsGrid(await fetchSheetGrid(meta.sheetId, playerTab.gid), false)
			: [];
		const pool = poolTab
			? parseMappoolGrid(await fetchSheetGrid(meta.sheetId, poolTab.gid))
			: { mappools: [], tiebreakerSetId: undefined };
		const matches = matchTab
			? parseStackedMatchesGrid(await fetchSheetGrid(meta.sheetId, matchTab.gid), {
					rowsPerSide: 1
				})
			: [];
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
