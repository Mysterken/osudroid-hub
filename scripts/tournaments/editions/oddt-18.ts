import { parseStandardTabsEdition } from '../parsers/shared.ts';
import type { ArchiveManifestEntry, EditionImporter } from '../types.ts';

const meta: ArchiveManifestEntry = {
	edition: 18,
	slug: 'oddt-18',
	shortName: 'ODDT 18',
	name: 'osu!droid 18th Discord Tournament',
	year: 2026,
	startDate: '2026-05-15',
	endDate: '2026-06-28',
	sheetId: '1FzrA8nZI3WvmQtqaxQ7dA1Wt0H_gDDxq0SLQUP29GjI',
	format: '2v2'
};

export const oddt18: EditionImporter = {
	meta,
	parse: () => parseStandardTabsEdition(meta, { isTeam: true })
};
