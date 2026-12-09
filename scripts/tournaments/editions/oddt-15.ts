import { parseStandardTabsEdition } from '../parsers/shared.ts';
import type { ArchiveManifestEntry, EditionImporter } from '../types.ts';

const meta: ArchiveManifestEntry = {
	edition: 15,
	slug: 'oddt-15',
	shortName: 'ODDT 15',
	name: 'osu!droid 15th Discord Tournament',
	year: 2024,
	startDate: '2023-12-23',
	endDate: '2024-02-04',
	sheetId: '1Q5tEK9NEsyqSYlimj2eF8K2jc2yFBS0uL-IPfa4NgvM',
	format: '1v1'
};

export const oddt15: EditionImporter = {
	meta,
	parse: () => parseStandardTabsEdition(meta, { isTeam: false })
};
