import { parseOddt12 } from '../parsers/legacy123.ts';
import type { ArchiveManifestEntry, EditionImporter } from '../types.ts';

const meta: ArchiveManifestEntry = {
	edition: 2,
	slug: 'oddt-2',
	shortName: 'ODDT 2',
	name: 'osu!droid 2nd Discord Tournament',
	year: 2017,
	startDate: '2017-07-07',
	endDate: '2017-07-29',
	sheetId: '1UqQFqBtINwmQS1ijwfNsOnFmxMtLpOc-gCopRgXDJnA',
	format: '1v1'
};

export const oddt02: EditionImporter = {
	meta,
	parse: () => parseOddt12(meta)
};
