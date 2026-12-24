import fs from 'node:fs';
import path from 'node:path';
import * as v from 'valibot';
import {
	buildRoleBadges,
	CustomBadgesFileSchema,
	type CustomBadgeDefinition,
	type PlayerRoleFlags,
	type ProfileBadge
} from '#lib/models/badge.ts';
import { getPlayerTournamentHistory } from '#lib/services/tournamentService.ts';
import logger from '#lib/utils/logger.ts';

let badgesPath = path.resolve('data/badges.json');
let cachedSignature = '';
let cachedCustomBadges: CustomBadgeDefinition[] = [];

/**
 * Override the curated badges JSON file path and reset the cache (primarily for tests).
 */
export function configureBadgesPath(customPath: string): void {
	badgesPath = customPath;
	cachedSignature = '';
	cachedCustomBadges = [];
}

function loadCustomBadges(): CustomBadgeDefinition[] {
	if (!fs.existsSync(badgesPath)) {
		cachedSignature = '';
		cachedCustomBadges = [];
		return cachedCustomBadges;
	}

	const stat = fs.statSync(badgesPath);
	const signature = `${stat.mtimeMs}:${stat.size}`;
	if (signature === cachedSignature && cachedSignature !== '') {
		return cachedCustomBadges;
	}

	try {
		const raw = fs.readFileSync(badgesPath, 'utf-8');
		const json: unknown = JSON.parse(raw);
		const result = v.safeParse(CustomBadgesFileSchema, json);
		if (!result.success) {
			logger.warn(
				{ issues: result.issues.map((i) => i.message) },
				'Invalid data/badges.json schema; ignoring custom badges'
			);
			return [];
		}
		cachedCustomBadges = result.output;
		cachedSignature = signature;
	} catch (err) {
		logger.warn({ err }, 'Failed to read data/badges.json');
		return [];
	}

	return cachedCustomBadges;
}

function formatStaffShortLabel(role: string, shortName: string): string {
	const lower = role.toLowerCase();
	if (lower.includes('host')) return `HOST • ${shortName}`;
	if (lower.includes('ref')) return `REF • ${shortName}`;
	if (lower.includes('stream')) return `STREAM • ${shortName}`;
	if (lower.includes('comm')) return `COMM • ${shortName}`;
	if (lower.includes('pool')) return `POOL • ${shortName}`;
	if (lower.includes('sponsor')) return `SPONSOR • ${shortName}`;
	return `STAFF • ${shortName}`;
}

export { buildRoleBadges };

type TournamentHistoryEntry = ReturnType<typeof getPlayerTournamentHistory>[number];

const PODIUM_BADGE_META: Record<
	1 | 2 | 3,
	{
		suffix: string;
		titleSuffix: string;
		labelPrefix: string;
		descPrefix: string;
		accentColor: string;
		icon: ProfileBadge['icon'];
	}
> = {
	1: {
		suffix: '1st',
		titleSuffix: 'Champion',
		labelPrefix: '1ST',
		descPrefix: '1st place winner of',
		accentColor: '#fbbf24',
		icon: 'trophy'
	},
	2: {
		suffix: '2nd',
		titleSuffix: 'Runner-up',
		labelPrefix: '2ND',
		descPrefix: '2nd place finalist in',
		accentColor: '#cbd5e1',
		icon: 'medal'
	},
	3: {
		suffix: '3rd',
		titleSuffix: '3rd Place',
		labelPrefix: '3RD',
		descPrefix: '3rd place podium finisher in',
		accentColor: '#e07a3c',
		icon: 'medal'
	}
};

function buildPlayerTournamentBadge(
	entry: TournamentHistoryEntry,
	standingsHash: string
): ProfileBadge | null {
	const rank = entry.placementRank ?? 999;
	const href = `/tournaments/${entry.slug}${standingsHash}`;
	const awardedAt = entry.endDate ?? entry.startDate;

	if (entry.badgeGrant) {
		const grantSlug = entry.badgeGrant.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
		return {
			id: `tournament-${entry.slug}-${grantSlug}`,
			title: entry.badgeGrant.title,
			shortLabel: entry.badgeGrant.shortLabel ?? `${entry.placement} • ${entry.shortName}`,
			description:
				entry.badgeGrant.description ?? `${entry.placement} place in ${entry.name} (${entry.year})`,
			category: 'tournament',
			imageUrl: entry.badgeGrant.imageUrl ?? entry.badgeImageUrl,
			backgroundImageUrl: entry.bannerUrl,
			accentColor: entry.badgeGrant.accentColor ?? entry.accentColor ?? '#f59e0b',
			icon: rank === 1 ? 'trophy' : 'medal',
			awardedAt,
			href
		};
	}

	const podium = PODIUM_BADGE_META[rank as 1 | 2 | 3];
	if (!podium) return null;

	return {
		id: `tournament-${entry.slug}-${podium.suffix}`,
		title: `${entry.name} ${podium.titleSuffix}`,
		shortLabel: `${podium.labelPrefix} • ${entry.shortName}`,
		description: `${podium.descPrefix} ${entry.name} (${entry.year}).`,
		category: 'tournament',
		imageUrl: entry.badgeImageUrl,
		backgroundImageUrl: entry.bannerUrl,
		accentColor: podium.accentColor,
		icon: podium.icon,
		awardedAt,
		href
	};
}

function buildStaffTournamentBadge(
	entry: TournamentHistoryEntry,
	roles: string[],
	staffSuffix: string
): ProfileBadge {
	const isMulti = roles.length > 1;
	const primaryRole = roles[0] ?? 'Staff';
	const isSponsorOnly = !isMulti && /sponsor/i.test(primaryRole);
	const rolesList = roles.join(', ');
	return {
		id: `tournament-${entry.slug}-staff`,
		title: isMulti ? `${entry.name} Staff (${rolesList})` : `${entry.name} ${primaryRole}`,
		shortLabel: isMulti
			? `STAFF • ${entry.shortName}`
			: formatStaffShortLabel(primaryRole, entry.shortName),
		description: `Served as ${rolesList} for ${entry.name} (${entry.year}).`,
		category: 'staff',
		imageUrl: entry.badgeImageUrl,
		backgroundImageUrl: entry.bannerUrl,
		accentColor: isSponsorOnly ? '#34d399' : '#a78bfa',
		icon: isSponsorOnly ? 'heart' : 'shield',
		awardedAt: entry.endDate ?? entry.startDate,
		href: `/tournaments/${entry.slug}${staffSuffix}`
	};
}

function buildCustomBadge(
	def: CustomBadgeDefinition,
	recipient: CustomBadgeDefinition['recipients'][number]
): ProfileBadge {
	return {
		id: def.id,
		title: def.title,
		shortLabel: def.shortLabel ?? def.title.slice(0, 14).toUpperCase(),
		description: recipient.note ? `${def.description} (${recipient.note})` : def.description,
		category: def.category,
		imageUrl: def.imageUrl,
		accentColor: def.accentColor ?? '#ec4899',
		icon: def.icon ?? 'award',
		awardedAt: recipient.awardedAt,
		href: def.href
	};
}

export function getPlayerBadges(
	uid: number,
	username?: string,
	flags?: PlayerRoleFlags
): ProfileBadge[] {
	const badges: ProfileBadge[] = [];
	const seenIds = new Set<string>();

	const pushUnique = (badge: ProfileBadge | null) => {
		if (!badge || seenIds.has(badge.id)) return;
		seenIds.add(badge.id);
		badges.push(badge);
	};

	const standingsHash = username ? `#standings=${encodeURIComponent(username)}` : '';
	const staffSuffix = `?tab=staff${username ? `#staff=${encodeURIComponent(username)}` : ''}`;

	const staffBySlug = new Map<string, { entry: TournamentHistoryEntry; roles: string[] }>();

	for (const entry of getPlayerTournamentHistory(uid, username)) {
		if (entry.kind === 'player') {
			pushUnique(buildPlayerTournamentBadge(entry, standingsHash));
		} else if (entry.kind === 'staff' && entry.grantsBadge) {
			const role = entry.staffRole ?? 'Staff';
			const existing = staffBySlug.get(entry.slug);
			if (!existing) {
				staffBySlug.set(entry.slug, { entry, roles: [role] });
			} else if (!existing.roles.includes(role)) {
				existing.roles.push(role);
			}
		}
	}

	for (const { entry, roles } of staffBySlug.values()) {
		pushUnique(buildStaffTournamentBadge(entry, roles, staffSuffix));
	}

	for (const roleBadge of buildRoleBadges(flags)) {
		pushUnique(roleBadge);
	}

	for (const def of loadCustomBadges()) {
		const recipient = def.recipients.find((r) => r.uid === uid);
		if (recipient) pushUnique(buildCustomBadge(def, recipient));
	}

	return badges;
}
