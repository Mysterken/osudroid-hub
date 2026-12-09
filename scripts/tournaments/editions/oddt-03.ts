import { parseOddt3 } from '../parsers/legacy123.ts';
import type { ArchiveManifestEntry, EditionImporter } from '../types.ts';

const meta: ArchiveManifestEntry = {
	edition: 3,
	slug: 'oddt-3',
	shortName: 'ODDT 3',
	name: 'osu!droid 3rd Discord Tournament',
	year: 2017,
	startDate: '2017-08-12',
	endDate: '2017-09-10',
	sheetId: '1sPBVCKJ4EcxrO21fcdAuOp4LclDQeB77sKMrWmoXNfA',
	format: '1v1'
};

export const oddt03: EditionImporter = {
	meta,
	parse: () => parseOddt3(meta)
};
