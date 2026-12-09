import fs from 'node:fs';
import path from 'node:path';
import * as v from 'valibot';
import {
	TournamentSchema,
	type HallOfFameEntry,
	type PlayerTournamentEntry,
	type Tournament,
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
import logger from '#lib/utils/logger.ts';

let tournamentsDir = path.resolve('data/tournaments');
let cachedMtimeSignature = '';
let cachedTournaments: Tournament[] = [];

/**
 * Override the tournaments JSON directory and reset the in-memory cache (primarily for tests).
 */
export function configureTournamentsDir(customDir: string): void {
	tournamentsDir = customDir;
	cachedMtimeSignature = '';
	cachedTournaments = [];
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
		return cachedTournaments;
	}

	const entries = fs
		.readdirSync(tournamentsDir, { withFileTypes: true })
		.filter(
			(entry) => entry.isFile() && entry.name.endsWith('.json') && !entry.name.startsWith('.')
		)
		.map((entry) => {
			const fullPath = path.join(tournamentsDir, entry.name);
			const stat = fs.statSync(fullPath);
			return { name: entry.name, fullPath, mtimeMs: stat.mtimeMs, size: stat.size };
		})
		.sort((a, b) => a.name.localeCompare(b.name));

	const overridesDir = path.join(tournamentsDir, 'overrides');
	const overrideEntries = fs.existsSync(overridesDir)
		? fs
				.readdirSync(overridesDir, { withFileTypes: true })
				.filter(
					(entry) => entry.isFile() && entry.name.endsWith('.json') && !entry.name.startsWith('.')
				)
				.map((entry) => {
					const fullPath = path.join(overridesDir, entry.name);
					const stat = fs.statSync(fullPath);
					return {
						name: `overrides/${entry.name}`,
						fullPath,
						mtimeMs: stat.mtimeMs,
						size: stat.size
					};
				})
				.sort((a, b) => a.name.localeCompare(b.name))
		: [];

	const signature = [...entries, ...overrideEntries]
		.map((e) => `${e.name}:${e.mtimeMs}:${e.size}`)
		.join('|');
	if (signature === cachedMtimeSignature && cachedMtimeSignature !== '') {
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
			const editionOv = editionOverrides.get(result.output.slug.toLowerCase());
			const merged =
				entitiesOverride || editionOv
					? applyTournamentOverrides(result.output, entitiesOverride, editionOv)
					: result.output;
			parsed.push(merged);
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

function buildSearchIndex(t: Tournament): TournamentSearchIndex {
	const players = new Set<string>();
	const teams = new Set<string>();
	const staff = new Set<string>();
	const maps = new Set<string>();

	for (const s of t.standings) {
		if (s.teamName?.trim()) teams.add(s.teamName.trim());
		for (const p of s.players) {
			if (p.username.trim()) players.add(p.username.trim());
		}
	}

	for (const q of t.qualifiers ?? []) {
		if (q.username.trim()) players.add(q.username.trim());
	}

	for (const tq of t.teamQualifiers ?? []) {
		if (tq.username.trim()) teams.add(tq.username.trim());
	}

	for (const m of t.matches ?? []) {
		for (const p of m.playersA ?? []) {
			if (p.username.trim()) players.add(p.username.trim());
		}
		for (const p of m.playersB ?? []) {
			if (p.username.trim()) players.add(p.username.trim());
		}
	}

	for (const group of t.staff ?? []) {
		for (const p of group.players) {
			if (p.username.trim()) staff.add(p.username.trim());
		}
	}

	for (const round of t.mappools ?? []) {
		for (const map of round.maps) {
			const label = [map.title, map.mapper ? `(${map.mapper})` : ''].filter(Boolean).join(' ');
			if (label) maps.add(label);
		}
	}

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
		description: t.description,
		bannerUrl: resolveBannerUrl(t),
		tiebreakerSetId: t.tiebreakerSetId,
		accentColor: t.accentColor,
		links: t.links ?? {},
		participantCount: uniquePlayers.size,
		mappoolCount,
		matchCount: t.matches?.length ?? 0,
		staffCount,
		hasQualifiers: (t.qualifiers?.length ?? 0) > 0,
		hasBracket: (t.matches?.length ?? 0) > 0,
		podium: buildPodium(t.standings),
		searchIndex: buildSearchIndex(t)
	};
}

export function computeHallOfFame(tournaments: Tournament[]): HallOfFameEntry[] {
	const byKey = new Map<string, HallOfFameEntry>();
	const nameToKey = new Map<string, string>();

	// Process newest first so UIDs & latest casing take precedence
	for (const t of tournaments) {
		if (t.status === 'upcoming') continue;
		const seenInTournament = new Set<string>();

		for (const standing of t.standings) {
			const rank = getStandingRank(standing);
			for (const p of standing.players) {
				const lowerName = p.username.toLowerCase();
				const existingKey = p.uid
					? byKey.has(`uid:${p.uid}`)
						? `uid:${p.uid}`
						: nameToKey.get(lowerName)
					: nameToKey.get(lowerName);
				const key = existingKey ?? (p.uid ? `uid:${p.uid}` : `name:${lowerName}`);

				if (!byKey.has(key)) {
					byKey.set(key, {
						...(p.uid ? { uid: p.uid } : {}),
						username: p.username,
						...(p.countryCode ? { countryCode: p.countryCode } : {}),
						titles: 0,
						podiums: 0,
						appearances: 0,
						bestPlacement: standing.placement,
						bestPlacementRank: rank,
						tournaments: []
					});
				}
				nameToKey.set(lowerName, key);

				const entry = byKey.get(key)!;
				if (!entry.uid && p.uid) entry.uid = p.uid;
				if (!entry.countryCode && p.countryCode) entry.countryCode = p.countryCode;

				if (!seenInTournament.has(key)) {
					seenInTournament.add(key);
					entry.appearances++;
					if (rank === 1) entry.titles++;
					if (rank <= 3) entry.podiums++;
					if (rank < entry.bestPlacementRank) {
						entry.bestPlacementRank = rank;
						entry.bestPlacement = standing.placement;
					}
					if (rank <= 8 || entry.tournaments.length < 3) {
						entry.tournaments.push({
							slug: t.slug,
							shortName: t.shortName,
							year: t.year,
							placement: standing.placement
						});
					}
				}
			}
		}
	}

	return [...byKey.values()]
		.filter((e) => e.titles > 0 || e.podiums > 0 || e.appearances >= 3)
		.sort((a, b) => {
			if (b.titles !== a.titles) return b.titles - a.titles;
			if (b.podiums !== a.podiums) return b.podiums - a.podiums;
			if (b.appearances !== a.appearances) return b.appearances - a.appearances;
			return a.bestPlacementRank - b.bestPlacementRank;
		})
		.slice(0, 12);
}

export function listTournaments(filters?: { year?: number; format?: string; q?: string }): {
	tournaments: TournamentSummary[];
	years: number[];
	formats: string[];
	hallOfFame: HallOfFameEntry[];
} {
	const all = loadAllTournaments();
	const years = [...new Set(all.map((t) => t.year))].sort((a, b) => b - a);
	const formats = [...new Set(all.map((t) => t.format))];

	const q = filters?.q?.trim().toLowerCase();
	const filtered = all.filter((t) => {
		if (filters?.year && t.year !== filters.year) return false;
		if (filters?.format && t.format !== filters.format) return false;
		if (q) {
			const index = buildSearchIndex(t);
			if (!matchesQuery(t, q, index)) return false;
		}
		return true;
	});

	return {
		tournaments: filtered.map(toSummary),
		years,
		formats,
		hallOfFame: computeHallOfFame(all)
	};
}

export function getTournamentBySlug(slug: string): Tournament | null {
	const normalized = slug.trim().toLowerCase();
	const found = loadAllTournaments().find((t) => t.slug === normalized) ?? null;
	if (!found) return null;
	const bannerUrl = resolveBannerUrl(found);
	return bannerUrl && bannerUrl !== found.bannerUrl ? { ...found, bannerUrl } : found;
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
		for (const standing of t.standings) {
			const matched = standing.players.some(
				(p) =>
					p.uid === uid ||
					(p.uid === undefined && normalizedName && p.username.toLowerCase() === normalizedName)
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
					kind: 'player',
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

		for (const staffGroup of t.staff ?? []) {
			const matched = staffGroup.players.some(
				(p) =>
					p.uid === uid ||
					(p.uid === undefined && normalizedName && p.username.toLowerCase() === normalizedName)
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
