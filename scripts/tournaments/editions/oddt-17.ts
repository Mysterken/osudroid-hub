import { parseStandardTabsEdition } from '../parsers/shared.ts';
import type { ArchiveManifestEntry, EditionImporter } from '../types.ts';

const meta: ArchiveManifestEntry = {
	edition: 17,
	slug: 'oddt-17',
	shortName: 'ODDT 17',
	name: 'osu!droid 17th Discord Tournament',
	year: 2025,
	startDate: '2025-08-22',
	endDate: '2025-10-12',
	sheetId: '1n6vx6A-qqyiRR8V6UuWzqaOUkCRTjZzVSwkgpcUIsqw',
	format: '1v1'
};

export const oddt17: EditionImporter = {
	meta,
	parse: () => parseStandardTabsEdition(meta, { isTeam: false })
};
