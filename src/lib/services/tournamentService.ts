import fs from 'node:fs';
import path from 'node:path';
import * as v from 'valibot';
import {
	TournamentSchema,
	type HallOfFameEntry,
	type PlayerTournamentEntry,
	type Tournament,
	type TournamentCategory,
	type TournamentSearchIndex,
	type TournamentStanding,
	type TournamentSummary
} from '#lib/models/tournament.ts';
import {
	applyTournamentOverrides,
	TournamentEditionOverrideSchema,
	TournamentEntitiesOverrideSchema,
	type TournamentEditionOverride,
	type TournamentEntitiesOverride
} from '#lib/models/tournamentOverrides.ts';
import { advanceBracket } from '#lib/utils/tournamentAdvance.ts';
import { getRankingGrades, getRankingProfileUid, ordinal } from '#lib/utils/tournamentRanking.ts';
import logger from '#lib/utils/logger.ts';

const SCAN_THROTTLE_MS = 5_000;

interface CachedCatalog {
	summaries: TournamentSummary[];
	years: number[];
	formats: string[];
	hallOfFame: HallOfFameEntry[];
}

let tournamentsDir = process.env.TOURNAMENTS_DIR
	? path.resolve(process.env.TOURNAMENTS_DIR)
	: path.resolve('data/tournaments');
let cachedMtimeSignature = '';
let cachedTournaments: Tournament[] = [];
let cachedCatalog: CachedCatalog | null = null;
let cachedUidToNames = new Map<number, string[]>();
let lastScanAt = 0;

/**
 * Override the tournaments JSON directory and reset the in-memory cache (primarily for tests).
 */
export function configureTournamentsDir(customDir: string): void {
	tournamentsDir = customDir;
	cachedMtimeSignature = '';
	cachedTournaments = [];
	cachedCatalog = null;
	cachedUidToNames.clear();
	lastScanAt = 0;
}

interface ScannedJsonFile {
	name: string;
	fullPath: string;
	mtimeMs: number;
	size: number;
	defaultCategory: TournamentCategory;
}

function scanJsonFiles(
	dir: string,
	prefix: string,
	defaultCategory: TournamentCategory
): ScannedJsonFile[] {
	if (!fs.existsSync(dir)) return [];
	return fs
		.readdirSync(dir, { withFileTypes: true })
		.filter(
			(entry) => entry.isFile() && entry.name.endsWith('.json') && !entry.name.startsWith('.')
		)
		.map((entry) => {
			const fullPath = path.join(dir, entry.name);
			const stat = fs.statSync(fullPath);
			return {
				name: `${prefix}${entry.name}`,
				fullPath,
				mtimeMs: stat.mtimeMs,
				size: stat.size,
				defaultCategory
			};
		})
		.sort((a, b) => a.name.localeCompare(b.name));
}

function loadValidatedOverride<T>(
	filePath: string,
	schema: v.GenericSchema<unknown, T>
): T | undefined {
	if (!fs.existsSync(filePath)) return undefined;
	try {
		const raw = fs.readFileSync(filePath, 'utf-8');
		const json: unknown = JSON.parse(raw);
		const result = v.safeParse(schema, json);
		if (!result.success) {
			logger.warn(
				{ file: filePath, issues: result.issues.map((i) => i.message) },
				'Skipping invalid tournament override JSON file'
			);
			return undefined;
		}
		return result.output;
	} catch (err) {
		logger.warn({ file: filePath, err }, 'Failed to read tournament override JSON file');
		return undefined;
	}
}

function loadAllTournaments(): Tournament[] {
	if (!fs.existsSync(tournamentsDir)) {
		cachedMtimeSignature = '';
		cachedTournaments = [];
		cachedCatalog = null;
		lastScanAt = 0;
		return cachedTournaments;
	}

	const now = Date.now();
	if (!process.env.VITEST && cachedMtimeSignature !== '' && now - lastScanAt < SCAN_THROTTLE_MS) {
		return cachedTournaments;
	}

	const entries = [
		...scanJsonFiles(tournamentsDir, '', 'official'),
		...scanJsonFiles(path.join(tournamentsDir, 'unofficial'), 'unofficial/', 'unofficial')
	];

	const overridesDir = path.join(tournamentsDir, 'overrides');
	const overrideEntries = scanJsonFiles(overridesDir, 'overrides/', 'official');

	const signature = [...entries, ...overrideEntries]
		.map((e) => `${e.name}:${e.mtimeMs}:${e.size}`)
		.join('|');
	if (signature === cachedMtimeSignature && cachedMtimeSignature !== '') {
		lastScanAt = now;
		return cachedTournaments;
	}

	const entitiesOverride: TournamentEntitiesOverride | undefined = loadValidatedOverride(
		path.join(overridesDir, 'entities.json'),
		TournamentEntitiesOverrideSchema
	);

	const editionOverrides = new Map<string, TournamentEditionOverride>();
	for (const ovEntry of overrideEntries) {
		const base = path.basename(ovEntry.name, '.json');
		if (base === 'entities') continue;
		const parsedOv = loadValidatedOverride(ovEntry.fullPath, TournamentEditionOverrideSchema);
		if (parsedOv) editionOverrides.set(base.toLowerCase(), parsedOv);
	}

	const parsed: Tournament[] = [];
	for (const entry of entries) {
		try {
			const raw = fs.readFileSync(entry.fullPath, 'utf-8');
			const json: unknown = JSON.parse(raw);
			const result = v.safeParse(TournamentSchema, json);
			if (!result.success) {
				logger.warn(
					{ file: entry.name, issues: result.issues.map((i) => i.message) },
					'Skipping invalid tournament JSON file'
				);
				continue;
			}
			const withCategory: Tournament = {
				...result.output,
				category: result.output.category ?? entry.defaultCategory
			};
			const editionOv = editionOverrides.get(withCategory.slug.toLowerCase());
			// The shared player list links by name, which is only safe for official editions
			const entities =
				entitiesOverride && withCategory.category === 'unofficial'
					? { ...entitiesOverride, players: {} }
					: entitiesOverride;
			const merged =
				entities || editionOv
					? applyTournamentOverrides(withCategory, entities, editionOv)
					: withCategory;
			parsed.push(advanceBracket(merged));
		} catch (err) {
			logger.warn({ file: entry.name, err }, 'Failed to load tournament JSON file');
		}
	}

	parsed.sort((a, b) => {
		const editionDiff = (b.edition ?? 0) - (a.edition ?? 0);
		if (editionDiff !== 0) return editionDiff;
		if (b.year !== a.year) return b.year - a.year;
		return b.startDate.localeCompare(a.startDate);
	});

	cachedTournaments = parsed;
	cachedMtimeSignature = signature;
	cachedCatalog = null;
	cachedUidToNames = new Map<number, string[]>();
	if (entitiesOverride?.players) {
		for (const entry of Object.values(entitiesOverride.players)) {
			if (!entry.uid) continue;
			const list = cachedUidToNames.get(entry.uid) ?? [];
			if (entry.username) list.push(entry.username);
			for (const alias of entry.aliases ?? []) {
				list.push(alias);
			}
			cachedUidToNames.set(entry.uid, list);
		}
	}
	lastScanAt = Date.now();
	return cachedTournaments;
}

function getStandingRank(standing: TournamentStanding): number {
	if (standing.placementRank !== undefined) return standing.placementRank;
	const numMatch = standing.placement.match(/^(\d+)/);
	if (numMatch) return Number(numMatch[1]);
	const topMatch = standing.placement.match(/^Top\s+(\d+)/i);
	if (topMatch) return Number(topMatch[1]);
	return 999;
}

function buildPodium(standings: TournamentStanding[]): TournamentStanding[] {
	return [...standings]
		.filter((s) => getStandingRank(s) <= 3)
		.sort((a, b) => getStandingRank(a) - getStandingRank(b))
		.slice(0, 3);
}

function resolveBannerUrl(t: Tournament): string | undefined {
	if (t.bannerUrl) return t.bannerUrl;
	if (t.tiebreakerSetId) {
		return `https://assets.ppy.sh/beatmaps/${t.tiebreakerSetId}/covers/cover@2x.jpg`;
	}
	return undefined;
}

function addTrimmed(target: Set<string>, value?: string): void {
	const trimmed = value?.trim();
	if (trimmed) target.add(trimmed);
}

function addPlayerUsernames(
	target: Set<string>,
	players?: Array<{ uid?: number; username: string }>
): void {
	for (const p of players ?? []) {
		addTrimmed(target, p.username);
		if (p.uid) {
			for (const alias of cachedUidToNames.get(p.uid) ?? []) {
				addTrimmed(target, alias);
			}
		}
	}
}

function collectStandingsSearchTerms(
	standings: Tournament['standings'],
	players: Set<string>,
	teams: Set<string>
): void {
	for (const s of standings) {
		addTrimmed(teams, s.teamName);
		addPlayerUsernames(players, s.players);
	}
}

function rankingPlayers(t: Tournament): Array<{ uid?: number; username: string }> {
	return (t.ranking ?? []).map((entry) => ({
		uid: getRankingProfileUid(entry),
		username: entry.username
	}));
}

function collectMapSearchTerms(mappools: Tournament['mappools'], maps: Set<string>): void {
	for (const round of mappools ?? []) {
		for (const map of round.maps) {
			const label = [map.title, map.mapper ? `(${map.mapper})` : ''].filter(Boolean).join(' ');
			if (label) maps.add(label);
		}
	}
}

function buildSearchIndex(t: Tournament): TournamentSearchIndex {
	const players = new Set<string>();
	const teams = new Set<string>();
	const staff = new Set<string>();
	const maps = new Set<string>();

	collectStandingsSearchTerms(t.standings, players, teams);
	addPlayerUsernames(players, t.qualifiers);
	addPlayerUsernames(teams, t.teamQualifiers);
	addPlayerUsernames(players, rankingPlayers(t));

	for (const m of t.matches ?? []) {
		addPlayerUsernames(players, m.playersA);
		addPlayerUsernames(players, m.playersB);
	}

	for (const group of t.staff ?? []) {
		addPlayerUsernames(staff, group.players);
	}

	collectMapSearchTerms(t.mappools, maps);

	return {
		players: [...players],
		teams: [...teams],
		staff: [...staff],
		maps: [...maps]
	};
}

function matchesQuery(t: Tournament, q: string, index: TournamentSearchIndex): boolean {
	const hay = `${t.name} ${t.shortName} ${t.slug} ${t.year} ${t.format}`.toLowerCase();
	if (hay.includes(q)) return true;
	return (
		index.players.some((p) => p.toLowerCase().includes(q)) ||
		index.teams.some((team) => team.toLowerCase().includes(q)) ||
		index.staff.some((s) => s.toLowerCase().includes(q)) ||
		index.maps.some((m) => m.toLowerCase().includes(q))
	);
}

function toSummary(t: Tournament): TournamentSummary {
	const mappoolCount = (t.mappools ?? []).reduce((sum, round) => sum + round.maps.length, 0);
	const staffCount = (t.staff ?? []).reduce((sum, g) => sum + g.players.length, 0);
	const uniquePlayers = new Set<string>();
	for (const s of t.standings) {
		for (const p of s.players) {
			uniquePlayers.add(p.uid ? `uid:${p.uid}` : `name:${p.username.toLowerCase()}`);
		}
	}

	return {
		slug: t.slug,
		name: t.name,
		shortName: t.shortName,
		edition: t.edition,
		year: t.year,
		startDate: t.startDate,
		endDate: t.endDate,
		format: t.format,
		status: t.status,
		category: t.category ?? 'official',
		description: t.description,
		bannerUrl: resolveBannerUrl(t),
		tiebreakerSetId: t.tiebreakerSetId,
		accentColor: t.accentColor,
		links: t.links ?? {},
		participantCount: t.participantCount ?? uniquePlayers.size,
		mappoolCount,
		matchCount: t.matches?.length ?? 0,
		staffCount,
		hasQualifiers: (t.qualifiers?.length ?? 0) > 0,
		hasBracket: (t.matches?.length ?? 0) > 0,
		podium: buildPodium(t.standings),
		searchIndex: buildSearchIndex(t)
	};
}

function resolveHallOfFameKey(
	p: Tournament['standings'][number]['players'][number],
	byKey: Map<string, HallOfFameEntry>,
	nameToKey: Map<string, string>
): string {
	const lowerName = p.username.toLowerCase();
	if (p.uid && byKey.has(`uid:${p.uid}`)) {
		return `uid:${p.uid}`;
	}
	return nameToKey.get(lowerName) ?? (p.uid ? `uid:${p.uid}` : `name:${lowerName}`);
}

function getOrCreateHallOfFameEntry(
	key: string,
	p: Tournament['standings'][number]['players'][number],
	placement: string,
	rank: number,
	byKey: Map<string, HallOfFameEntry>
): HallOfFameEntry {
	let entry = byKey.get(key);
	if (!entry) {
		entry = {
			...(p.uid ? { uid: p.uid } : {}),
			username: p.username,
			...(p.countryCode ? { countryCode: p.countryCode } : {}),
			titles: 0,
			podiums: 0,
			appearances: 0,
			bestPlacement: placement,
			bestPlacementRank: rank,
			tournaments: []
		};
		byKey.set(key, entry);
	}
	if (!entry.uid && p.uid) entry.uid = p.uid;
	if (!entry.countryCode && p.countryCode) entry.countryCode = p.countryCode;
	return entry;
}

function recordHallOfFameAppearance(
	entry: HallOfFameEntry,
	t: Tournament,
	placement: string,
	rank: number
): void {
	entry.appearances++;
	if (rank === 1) entry.titles++;
	if (rank <= 3) entry.podiums++;
	if (rank < entry.bestPlacementRank) {
		entry.bestPlacementRank = rank;
		entry.bestPlacement = placement;
	}
	if (rank <= 8 || entry.tournaments.length < 3) {
		entry.tournaments.push({
			slug: t.slug,
			shortName: t.shortName,
			year: t.year,
			placement
		});
	}
}

function compareHallOfFame(a: HallOfFameEntry, b: HallOfFameEntry): number {
	return (
		b.titles - a.titles ||
		b.podiums - a.podiums ||
		b.appearances - a.appearances ||
		a.bestPlacementRank - b.bestPlacementRank
	);
}

export function computeHallOfFame(tournaments: Tournament[]): HallOfFameEntry[] {
	const byKey = new Map<string, HallOfFameEntry>();
	const nameToKey = new Map<string, string>();

	// Process newest first so UIDs & latest casing take precedence (official ODDT editions only)
	for (const t of tournaments) {
		if (t.status === 'upcoming' || t.category === 'unofficial') continue;
		const seenInTournament = new Set<string>();

		for (const standing of t.standings) {
			const rank = getStandingRank(standing);
			for (const p of standing.players) {
				const key = resolveHallOfFameKey(p, byKey, nameToKey);
				nameToKey.set(p.username.toLowerCase(), key);
				const entry = getOrCreateHallOfFameEntry(key, p, standing.placement, rank, byKey);

				if (!seenInTournament.has(key)) {
					seenInTournament.add(key);
					recordHallOfFameAppearance(entry, t, standing.placement, rank);
				}
			}
		}
	}

	return [...byKey.values()]
		.filter((e) => e.titles > 0 || e.podiums > 0 || e.appearances >= 3)
		.sort(compareHallOfFame)
		.slice(0, 12);
}

function getCatalogCache(): CachedCatalog {
	const all = loadAllTournaments();
	if (cachedCatalog) return cachedCatalog;

	cachedCatalog = {
		summaries: all.map(toSummary),
		years: [...new Set(all.map((t) => t.year))].sort((a, b) => b - a),
		formats: [...new Set(all.map((t) => t.format))],
		hallOfFame: computeHallOfFame(all)
	};
	return cachedCatalog;
}

export function listTournaments(filters?: {
	year?: number;
	format?: string;
	q?: string;
	category?: TournamentCategory;
}): {
	tournaments: TournamentSummary[];
	years: number[];
	formats: string[];
	hallOfFame: HallOfFameEntry[];
} {
	const catalog = getCatalogCache();
	const q = filters?.q?.trim().toLowerCase();
	if (!filters?.year && !filters?.format && !q && !filters?.category) {
		return {
			tournaments: catalog.summaries,
			years: catalog.years,
			formats: catalog.formats,
			hallOfFame: catalog.hallOfFame
		};
	}

	const all = loadAllTournaments();
	const matchedSlugs = new Set(
		all
			.filter((t) => {
				if (filters?.category && (t.category ?? 'official') !== filters.category) return false;
				if (filters?.year && t.year !== filters.year) return false;
				if (filters?.format && t.format !== filters.format) return false;
				if (q) {
					const index = buildSearchIndex(t);
					if (!matchesQuery(t, q, index)) return false;
				}
				return true;
			})
			.map((t) => t.slug)
	);

	return {
		tournaments: catalog.summaries.filter((s) => matchedSlugs.has(s.slug)),
		years: catalog.years,
		formats: catalog.formats,
		hallOfFame: catalog.hallOfFame
	};
}

/** Own banner of an unofficial event, stored beside its data so that it is never committed. */
export function getTournamentBanner(slug: string): Buffer | null {
	const file = path.join(tournamentsDir, 'unofficial', 'banners', `${slug}.jpg`);
	return /^[a-z0-9-]+$/.test(slug) && fs.existsSync(file) ? fs.readFileSync(file) : null;
}

export function getTournamentBySlug(slug: string): Tournament | null {
	const normalized = slug.trim().toLowerCase();
	const found = loadAllTournaments().find((t) => t.slug === normalized) ?? null;
	if (!found) return null;
	const bannerUrl = resolveBannerUrl(found);
	return bannerUrl && bannerUrl !== found.bannerUrl ? { ...found, bannerUrl } : found;
}

/**
 * Return known historical/current aliases keyed by UID for players appearing in this tournament.
 */
export function getTournamentUidAliases(tournament: Tournament): Record<number, string[]> {
	loadAllTournaments();
	const result: Record<number, string[]> = {};
	const collect = (players?: Array<{ uid?: number; username: string }>) => {
		for (const p of players ?? []) {
			if (!p.uid || result[p.uid]) continue;
			const names = (cachedUidToNames.get(p.uid) ?? []).filter(
				(name) => name.toLowerCase() !== p.username.toLowerCase()
			);
			if (names.length > 0) {
				result[p.uid] = names;
			}
		}
	};

	for (const s of tournament.standings) collect(s.players);
	collect(tournament.qualifiers);
	collect(rankingPlayers(tournament));
	return result;
}

export function getPlayerTournamentHistory(
	uid: number,
	username?: string
): PlayerTournamentEntry[] {
	const all = loadAllTournaments();
	const normalizedName = username?.trim().toLowerCase();
	const history: PlayerTournamentEntry[] = [];

	for (const t of all) {
		const bannerUrl = resolveBannerUrl(t);
		const ranked = t.ranking?.find((entry) => entry.uid === uid || entry.profileUid === uid);
		const rankedFields = ranked && {
			participantCount: t.participantCount,
			highlightName: ranked.username,
			...(ranked.grade
				? {
						grade: ranked.grade,
						gradeTier: getRankingGrades(t.ranking ?? []).indexOf(ranked.grade)
					}
				: {})
		};
		// An unofficial event links a profile by uid only, never by name alone
		const nameToMatch = t.category === 'unofficial' ? undefined : normalizedName;
		let placed = false;
		for (const standing of t.standings) {
			const matched = standing.players.some(
				(p) =>
					p.uid === uid ||
					(p.uid === undefined && nameToMatch && p.username.toLowerCase() === nameToMatch)
			);
			if (matched) {
				placed = true;
				history.push({
					slug: t.slug,
					name: t.name,
					shortName: t.shortName,
					edition: t.edition,
					year: t.year,
					startDate: t.startDate,
					endDate: t.endDate,
					format: t.format,
					kind: 'player',
					...rankedFields,
					placement: standing.placement,
					placementRank: getStandingRank(standing),
					teamName: standing.teamName,
					badgeGrant: standing.badgeGrant,
					badgeImageUrl: t.badgeImageUrl,
					bannerUrl,
					accentColor: t.accentColor
				});
			}
		}

		// Everyone else in a score ranking took part, at the place it gives them
		if (ranked && !placed) {
			history.push({
				slug: t.slug,
				name: t.name,
				shortName: t.shortName,
				edition: t.edition,
				year: t.year,
				startDate: t.startDate,
				endDate: t.endDate,
				format: t.format,
				kind: 'player',
				...rankedFields,
				placement: ordinal(ranked.rank),
				placementRank: ranked.rank,
				badgeImageUrl: t.badgeImageUrl,
				bannerUrl,
				accentColor: t.accentColor
			});
		}

		for (const staffGroup of t.staff ?? []) {
			const matched = staffGroup.players.some(
				(p) =>
					p.uid === uid ||
					(p.uid === undefined && nameToMatch && p.username.toLowerCase() === nameToMatch)
			);
			if (matched) {
				history.push({
					slug: t.slug,
					name: t.name,
					shortName: t.shortName,
					edition: t.edition,
					year: t.year,
					startDate: t.startDate,
					endDate: t.endDate,
					format: t.format,
					kind: 'staff',
					staffRole: staffGroup.role,
					grantsBadge: staffGroup.grantsBadge,
					badgeImageUrl: t.badgeImageUrl,
					bannerUrl,
					accentColor: t.accentColor
				});
			}
		}
	}

	return history;
}
