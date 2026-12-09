import { parseStandardTabsEdition } from '../parsers/shared.ts';
import type { ArchiveManifestEntry, EditionImporter } from '../types.ts';

const meta: ArchiveManifestEntry = {
	edition: 19,
	slug: 'oddt-19',
	shortName: 'ODDT 19',
	name: 'osu!droid 19th Discord Tournament',
	year: 2026,
	startDate: '2026-12-01',
	sheetId: '12WGhcifAkiZa5lUZd0vw9c76iYvWj-QMS81gk1NYVGs',
	format: '1v1',
	statusOverride: 'upcoming'
};

export const oddt19: EditionImporter = {
	meta,
	parse: () => parseStandardTabsEdition(meta, { isTeam: false })
};
