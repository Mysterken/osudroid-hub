import { describe, expect, it } from 'vitest';
import { getPlayerAvatarUrl, getPlayerBannerUrl } from './user.ts';

describe('user media URL helpers', () => {
	it('builds versioned API v2.3 avatar URLs', () => {
		expect(getPlayerAvatarUrl(42)).toBe(
			'https://new.osudroid.moe/api2/frontend/avatar/userid/42?size=256'
		);
		expect(getPlayerAvatarUrl('42', 128)).toBe(
			'https://new.osudroid.moe/api2/frontend/avatar/userid/42?size=128'
		);
		expect(getPlayerAvatarUrl(42, 0)).toBe(
			'https://new.osudroid.moe/api2/frontend/avatar/userid/42?size=0'
		);
	});

	it('returns null when BannerHash is null and appends cache-busting version when set', () => {
		expect(getPlayerBannerUrl(42, null)).toBeNull();
		expect(getPlayerBannerUrl(42, 'abc123')).toBe(
			'https://new.osudroid.moe/api2/frontend/banner/userid/42?v=abc123'
		);
		expect(getPlayerBannerUrl(42)).toBe('https://new.osudroid.moe/api2/frontend/banner/userid/42');
	});
});
