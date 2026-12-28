import type { Tournament, TournamentMappoolRound } from '../../src/lib/models/tournament.ts';

export type TournamentMappoolMap = TournamentMappoolRound['maps'][number] & {
	/** Lowest and highest BPM of the sheet, until the import picks one. Never written to the file. */
	bpmRange?: [number, number];
};
export type TournamentQualifierEntry = NonNullable<Tournament['qualifiers']>[number];

export interface Cell {
	text: string;
	href?: string;
}

export type Grid = Cell[][];

export interface SheetTab {
	name: string;
	gid: string;
}

export interface ArchiveManifestEntry {
	edition: number;
	slug: string;
	shortName: string;
	name: string;
	year: number;
	startDate: string;
	endDate?: string;
	sheetId: string;
	format: '1v1' | '2v2' | '3v3' | '4v4' | 'team' | 'country';
	statusOverride?: 'completed' | 'ongoing' | 'upcoming';
}

export interface EditionImporter {
	meta: ArchiveManifestEntry;
	parse: () => Promise<Partial<Tournament>>;
}

export interface PlayerCacheEntry {
	uid: number;
	username: string;
	countryCode?: string;
	fetchedAt: number;
}

export interface PlayerCacheFile {
	byUid: Record<string, PlayerCacheEntry>;
	byUsername: Record<string, PlayerCacheEntry>;
}
