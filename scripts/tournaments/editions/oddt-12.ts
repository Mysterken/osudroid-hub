import { parseStandardTabsEdition } from '../parsers/shared.ts';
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

export const oddt12: EditionImporter = {
	meta,
	parse: () => parseStandardTabsEdition(meta, { isTeam: true })
};
