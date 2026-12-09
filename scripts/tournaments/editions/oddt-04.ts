import { parseOddt4 } from '../parsers/legacy45.ts';
import type { ArchiveManifestEntry, EditionImporter } from '../types.ts';

const meta: ArchiveManifestEntry = {
	edition: 4,
	slug: 'oddt-4',
	shortName: 'ODDT 4',
	name: 'osu!droid 4th Discord Tournament',
	year: 2018,
	startDate: '2017-12-12',
	endDate: '2018-01-20',
	sheetId: '1ld2bpmQEfBJv7Vxl7ude75J9VLzU6mo8r_XGncrHfqw',
	format: '2v2'
};

export const oddt04: EditionImporter = {
	meta,
	parse: () => parseOddt4(meta)
};
