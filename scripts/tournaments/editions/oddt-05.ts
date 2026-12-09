import { parseOddt5 } from '../parsers/legacy45.ts';
import type { ArchiveManifestEntry, EditionImporter } from '../types.ts';

const meta: ArchiveManifestEntry = {
	edition: 5,
	slug: 'oddt-5',
	shortName: 'ODDT 5',
	name: 'osu!droid 5th Discord Tournament',
	year: 2018,
	startDate: '2018-07-13',
	endDate: '2018-09-02',
	sheetId: '1-fQBqqQrMrgk2egvshD9tp6Mpbq-gE6hpgdkum0h2fM',
	format: '1v1'
};

export const oddt05: EditionImporter = {
	meta,
	parse: () => parseOddt5(meta)
};
