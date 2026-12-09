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
	return `STAFF • ${shortName}`;
}

export { buildRoleBadges };

export function getPlayerBadges(
	uid: number,
	username?: string,
	flags?: PlayerRoleFlags
): ProfileBadge[] {
	const badges: ProfileBadge[] = [];
	const seenIds = new Set<string>();

	const pushUnique = (badge: ProfileBadge) => {
		if (seenIds.has(badge.id)) return;
		seenIds.add(badge.id);
		badges.push(badge);
	};

	const standingsHash = username ? `#standings=${encodeURIComponent(username)}` : '';
	const staffHash = username ? `#staff=${encodeURIComponent(username)}` : '';

	// 1. Auto-derived Tournament Badges (Champion / Podium / Custom Grant / Badged Staff)
	const history = getPlayerTournamentHistory(uid, username);
	for (const entry of history) {
		if (entry.kind === 'player') {
			const rank = entry.placementRank ?? 999;
			if (entry.badgeGrant) {
				pushUnique({
					id: `tournament-${entry.slug}-${entry.badgeGrant.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
					title: entry.badgeGrant.title,
					shortLabel: entry.badgeGrant.shortLabel ?? `${entry.placement} • ${entry.shortName}`,
					description:
						entry.badgeGrant.description ??
						`${entry.placement} place in ${entry.name} (${entry.year})`,
					category: 'tournament',
					imageUrl: entry.badgeGrant.imageUrl ?? entry.badgeImageUrl,
					backgroundImageUrl: entry.bannerUrl,
					accentColor: entry.badgeGrant.accentColor ?? entry.accentColor ?? '#f59e0b',
					icon: rank === 1 ? 'trophy' : 'medal',
					awardedAt: entry.endDate ?? entry.startDate,
					href: `/tournaments/${entry.slug}${standingsHash}`
				});
			} else if (rank === 1) {
				pushUnique({
					id: `tournament-${entry.slug}-1st`,
					title: `${entry.name} Champion`,
					shortLabel: `1ST • ${entry.shortName}`,
					description: `1st place winner of ${entry.name} (${entry.year}).`,
					category: 'tournament',
					imageUrl: entry.badgeImageUrl,
					backgroundImageUrl: entry.bannerUrl,
					accentColor: '#f59e0b',
					icon: 'trophy',
					awardedAt: entry.endDate ?? entry.startDate,
					href: `/tournaments/${entry.slug}${standingsHash}`
				});
			} else if (rank === 2) {
				pushUnique({
					id: `tournament-${entry.slug}-2nd`,
					title: `${entry.name} Runner-up`,
					shortLabel: `2ND • ${entry.shortName}`,
					description: `2nd place finalist in ${entry.name} (${entry.year}).`,
					category: 'tournament',
					imageUrl: entry.badgeImageUrl,
					backgroundImageUrl: entry.bannerUrl,
					accentColor: '#94a3b8',
					icon: 'medal',
					awardedAt: entry.endDate ?? entry.startDate,
					href: `/tournaments/${entry.slug}${standingsHash}`
				});
			} else if (rank === 3) {
				pushUnique({
					id: `tournament-${entry.slug}-3rd`,
					title: `${entry.name} 3rd Place`,
					shortLabel: `3RD • ${entry.shortName}`,
					description: `3rd place podium finisher in ${entry.name} (${entry.year}).`,
					category: 'tournament',
					imageUrl: entry.badgeImageUrl,
					backgroundImageUrl: entry.bannerUrl,
					accentColor: '#d97706',
					icon: 'medal',
					awardedAt: entry.endDate ?? entry.startDate,
					href: `/tournaments/${entry.slug}${standingsHash}`
				});
			}
		} else if (entry.kind === 'staff' && entry.grantsBadge) {
			const role = entry.staffRole ?? 'Staff';
			pushUnique({
				id: `tournament-${entry.slug}-staff-${role.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
				title: `${entry.name} ${role}`,
				shortLabel: formatStaffShortLabel(role, entry.shortName),
				description: `Served as ${role} for ${entry.name} (${entry.year}).`,
				category: 'staff',
				imageUrl: entry.badgeImageUrl,
				backgroundImageUrl: entry.bannerUrl,
				accentColor: '#8b5cf6',
				icon: 'shield',
				awardedAt: entry.endDate ?? entry.startDate,
				href: `/tournaments/${entry.slug}${staffHash}`
			});
		}
	}

	// 2. osu!droid API Role Badges
	for (const roleBadge of buildRoleBadges(flags)) {
		pushUnique(roleBadge);
	}

	// 3. Curated Custom Badges from data/badges.json
	for (const def of loadCustomBadges()) {
		const recipient = def.recipients.find((r) => r.uid === uid);
		if (!recipient) continue;
		pushUnique({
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
		});
	}

	return badges;
}
