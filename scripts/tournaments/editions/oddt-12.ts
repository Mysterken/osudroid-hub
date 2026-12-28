import { parseBlockResultsGrid } from '../parsers/blockResults.ts';
import { parseStandardTabsEdition } from '../parsers/shared.ts';
import { fetchSheetGrid, fetchSpreadsheetTabs } from '../sheetClient.ts';
import type { ArchiveManifestEntry, EditionImporter } from '../types.ts';

const meta: ArchiveManifestEntry = {
	edition: 12,
	slug: 'oddt-12',
	shortName: 'ODDT 12',
	name: 'osu!droid 12th Discord Tournament',
	year: 2022,
	startDate: '2022-01-01',
	endDate: '2022-02-23',
	sheetId: '1CEZ5U8jDBGxgYqJQwtP-bhxLb4lmjEI0wHmFg00WOvA',
	format: '2v2'
};

const LOW_SEED = { round: 'Low Seed Qualifiers', idPrefix: 't12lsq.m' };

export const oddt12: EditionImporter = {
	meta,
	async parse() {
		const base = await parseStandardTabsEdition(meta, { isTeam: true });
		const tabs = await fetchSpreadsheetTabs(meta.sheetId);
		const lowTab = tabs.find((t) => /^low seed qualifiers$/i.test(t.name));
		if (lowTab) {
			const lowGrid = await fetchSheetGrid(meta.sheetId, lowTab.gid);
			base.matches = [...parseBlockResultsGrid(lowGrid, LOW_SEED), ...base.matches];
		}
		return base;
	}
};
