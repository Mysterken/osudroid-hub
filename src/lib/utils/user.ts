import type { ApiPlayer, MergedPlayer, ScraperPlayer } from '#lib/models/player.ts';

type User = ApiPlayer | ScraperPlayer | MergedPlayer;

export const AVATAR_BASE_URL = 'https://new.osudroid.moe/api2/frontend/avatar/userid/';
export const BANNER_BASE_URL = 'https://new.osudroid.moe/api2/frontend/banner/userid/';

export function getPlayerAvatarUrl(userId: number | string, size: 128 | 256 | 0 = 256): string {
	return `${AVATAR_BASE_URL}${encodeURIComponent(String(userId))}?size=${size}`;
}

export function getPlayerBannerUrl(
	userId: number | string,
	bannerHash?: string | null
): string | null {
	if (bannerHash === null) return null;

	const base = `${BANNER_BASE_URL}${encodeURIComponent(String(userId))}`;
	if (bannerHash) {
		return `${base}?v=${encodeURIComponent(bannerHash)}`;
	}
	return base;
}

export function getUserField<T extends keyof (ApiPlayer & ScraperPlayer & MergedPlayer)>(
	user: User | null,
	field: T,
	defaultValue: (ApiPlayer & ScraperPlayer & MergedPlayer)[T] | string | number | null = null
) {
	if (!user) return defaultValue;

	const hasField = field in user;

	if (
		(user.Source === 'api' && hasField) ||
		(user.Source === 'scraper' && hasField) ||
		(user.Source === 'merged' && hasField)
	) {
		return user[field as keyof User] ?? defaultValue;
	}

	return defaultValue;
}
