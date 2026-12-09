import { parseOddt12 } from '../parsers/legacy123.ts';
import type { ArchiveManifestEntry, EditionImporter } from '../types.ts';

const meta: ArchiveManifestEntry = {
	edition: 1,
	slug: 'oddt-1',
	shortName: 'ODDT 1',
	name: 'osu!droid 1st Discord Tournament',
	year: 2017,
	startDate: '2017-06-20',
	endDate: '2017-06-25',
	sheetId: '1lcPpcsdDS19l7Q1sy4iseRxisn6OQcNli7dBLf6i5fI',
	format: '1v1'
};

export const oddt01: EditionImporter = {
	meta,
	parse: () => parseOddt12(meta)
};
