import * as v from 'valibot';
import { m } from '#lib/paraglide/messages.js';
import type { Locale } from '#lib/paraglide/runtime.js';

export const BadgeCategorySchema = v.picklist([
	'tournament',
	'role',
	'community',
	'staff',
	'special'
]);

export type BadgeCategory = v.InferOutput<typeof BadgeCategorySchema>;

export interface ProfileBadge {
	id: string;
	title: string;
	shortLabel: string;
	description: string;
	category: BadgeCategory;
	imageUrl?: string;
	backgroundImageUrl?: string;
	accentColor: string;
	icon?: string;
	awardedAt?: string;
	href?: string;
}

export interface PlayerRoleFlags {
	Supporter?: boolean;
	CoreDeveloper?: boolean;
	Developer?: boolean;
	Contributor?: boolean;
}

export const CustomBadgeRecipientSchema = v.object({
	uid: v.pipe(v.number(), v.integer(), v.minValue(1)),
	awardedAt: v.optional(v.string()),
	note: v.optional(v.string())
});

export const CustomBadgeSchema = v.object({
	id: v.pipe(v.string(), v.regex(/^[a-z0-9-]+$/)),
	title: v.pipe(v.string(), v.trim(), v.minLength(1)),
	shortLabel: v.optional(v.string()),
	description: v.pipe(v.string(), v.trim(), v.minLength(1)),
	category: BadgeCategorySchema,
	imageUrl: v.optional(v.string()),
	accentColor: v.optional(v.string()),
	icon: v.optional(v.string()),
	href: v.optional(v.string()),
	recipients: v.array(CustomBadgeRecipientSchema)
});

export const CustomBadgesFileSchema = v.array(CustomBadgeSchema);

export type CustomBadgeDefinition = v.InferOutput<typeof CustomBadgeSchema>;

export function buildRoleBadges(flags?: PlayerRoleFlags, locale?: Locale): ProfileBadge[] {
	if (!flags) return [];
	const badges: ProfileBadge[] = [];

	if (flags.CoreDeveloper) {
		badges.push({
			id: 'role-core-developer',
			title: m.role_core_developer_title({}, { locale }),
			shortLabel: 'CORE DEV',
			description: m.role_core_developer_description({}, { locale }),
			category: 'role',
			accentColor: '#ec4899',
			icon: 'code'
		});
	}
	if (flags.Developer) {
		badges.push({
			id: 'role-developer',
			title: m.role_developer_title({}, { locale }),
			shortLabel: 'DEV',
			description: m.role_developer_description({}, { locale }),
			category: 'role',
			accentColor: '#3b82f6',
			icon: 'code'
		});
	}
	if (flags.Contributor) {
		badges.push({
			id: 'role-contributor',
			title: m.role_contributor_title({}, { locale }),
			shortLabel: 'CONTRIB',
			description: m.role_contributor_description({}, { locale }),
			category: 'role',
			accentColor: '#10b981',
			icon: 'sparkles'
		});
	}
	if (flags.Supporter) {
		badges.push({
			id: 'role-supporter',
			title: m.role_supporter_title({}, { locale }),
			shortLabel: 'SUPPORTER',
			description: m.role_supporter_description({}, { locale }),
			category: 'role',
			accentColor: '#f43f5e',
			icon: 'heart'
		});
	}

	return badges;
}
