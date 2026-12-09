import { parseStandardTabsEdition } from '../parsers/shared.ts';
import type { ArchiveManifestEntry, EditionImporter } from '../types.ts';

const meta: ArchiveManifestEntry = {
	edition: 14,
	slug: 'oddt-14',
	shortName: 'ODDT 14',
	name: 'osu!droid 14th Discord Tournament',
	year: 2023,
	startDate: '2022-12-24',
	endDate: '2023-02-05',
	sheetId: '1CujcrIMry8XI0kJKay8UDaakT93jkRpXbV3wkUoPPGs',
	format: '2v2'
};

export const oddt14: EditionImporter = {
	meta,
	parse: () => parseStandardTabsEdition(meta, { isTeam: true })
};
