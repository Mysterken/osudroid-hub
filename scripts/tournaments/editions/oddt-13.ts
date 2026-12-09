import { parseStandardTabsEdition } from '../parsers/shared.ts';
import type { ArchiveManifestEntry, EditionImporter } from '../types.ts';

const meta: ArchiveManifestEntry = {
	edition: 13,
	slug: 'oddt-13',
	shortName: 'ODDT 13',
	name: 'osu!droid 13th Discord Tournament',
	year: 2022,
	startDate: '2022-07-18',
	endDate: '2022-09-25',
	sheetId: '1Qj61EUvCYytP5sk5SIvTdoc3-cudi0KOaFooqrDXdCc',
	format: '1v1'
};

export const oddt13: EditionImporter = {
	meta,
	parse: () => parseStandardTabsEdition(meta, { isTeam: false, derivePlacements: true })
};
