import { parseStandardTabsEdition } from '../parsers/shared.ts';
import type { ArchiveManifestEntry, EditionImporter } from '../types.ts';

const meta: ArchiveManifestEntry = {
	edition: 16,
	slug: 'oddt-16',
	shortName: 'ODDT 16',
	name: 'osu!droid 16th Discord Tournament',
	year: 2025,
	startDate: '2025-01-04',
	endDate: '2025-02-16',
	sheetId: '1SZP36vA9gOaNAd5nC25-N0zyTPME6vFVwhlJFgSgtLw',
	format: '2v2'
};

export const oddt16: EditionImporter = {
	meta,
	parse: () => parseStandardTabsEdition(meta, { isTeam: true })
};
