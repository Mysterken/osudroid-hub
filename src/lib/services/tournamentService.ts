import fs from 'node:fs';
import path from 'node:path';
import * as v from 'valibot';
import {
	TournamentSchema,
	type PlayerTournamentEntry,
	type Tournament,
	type TournamentStanding,
	type TournamentSummary
} from '#lib/models/tournament.ts';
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

function loadAllTournaments(): Tournament[] {
	if (!fs.existsSync(tournamentsDir)) {
		cachedMtimeSignature = '';
		cachedTournaments = [];
		return cachedTournaments;
	}

	const entries = fs
		.readdirSync(tournamentsDir, { withFileTypes: true })
		.filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
		.map((entry) => {
			const fullPath = path.join(tournamentsDir, entry.name);
			const stat = fs.statSync(fullPath);
			return { name: entry.name, fullPath, mtimeMs: stat.mtimeMs, size: stat.size };
		})
		.sort((a, b) => a.name.localeCompare(b.name));

	const signature = entries.map((e) => `${e.name}:${e.mtimeMs}:${e.size}`).join('|');
	if (signature === cachedMtimeSignature && cachedMtimeSignature !== '') {
		return cachedTournaments;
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
			parsed.push(result.output);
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

function toSummary(t: Tournament): TournamentSummary {
	const mappoolCount = (t.mappools ?? []).reduce((sum, round) => sum + round.maps.length, 0);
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
		bannerUrl: t.bannerUrl,
		accentColor: t.accentColor,
		links: t.links ?? {},
		participantCount: uniquePlayers.size,
		mappoolCount,
		podium: buildPodium(t.standings)
	};
}

export function listTournaments(filters?: { year?: number; format?: string; q?: string }): {
	tournaments: TournamentSummary[];
	years: number[];
	formats: string[];
} {
	const all = loadAllTournaments();
	const years = [...new Set(all.map((t) => t.year))].sort((a, b) => b - a);
	const formats = [...new Set(all.map((t) => t.format))];

	const q = filters?.q?.trim().toLowerCase();
	const filtered = all.filter((t) => {
		if (filters?.year && t.year !== filters.year) return false;
		if (filters?.format && t.format !== filters.format) return false;
		if (q) {
			const hay = `${t.name} ${t.shortName} ${t.slug} ${t.year}`.toLowerCase();
			const playerMatch = t.standings.some((s) =>
				s.players.some((p) => p.username.toLowerCase().includes(q))
			);
			if (!hay.includes(q) && !playerMatch) return false;
		}
		return true;
	});

	return {
		tournaments: filtered.map(toSummary),
		years,
		formats
	};
}

export function getTournamentBySlug(slug: string): Tournament | null {
	const normalized = slug.trim().toLowerCase();
	return loadAllTournaments().find((t) => t.slug === normalized) ?? null;
}

export function getPlayerTournamentHistory(
	uid: number,
	username?: string
): PlayerTournamentEntry[] {
	const all = loadAllTournaments();
	const normalizedName = username?.trim().toLowerCase();
	const history: PlayerTournamentEntry[] = [];

	for (const t of all) {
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
					accentColor: t.accentColor
				});
			}
		}
	}

	return history;
}
