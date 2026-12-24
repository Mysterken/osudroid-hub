import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { configureBadgesPath, getPlayerBadges } from './badgeService.ts';
import { configureTournamentsDir } from './tournamentService.ts';

describe('badgeService', () => {
	let tempDir: string;
	let badgesFile: string;

	beforeEach(() => {
		tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'osudroid-badges-'));
		badgesFile = path.join(tempDir, 'badges.json');
		configureTournamentsDir(tempDir);
		configureBadgesPath(badgesFile);

		fs.writeFileSync(
			path.join(tempDir, 'oddt-17.json'),
			JSON.stringify({
				slug: 'oddt-17',
				name: 'osu!droid 17th Discord Tournament',
				shortName: 'ODDT 17',
				edition: 17,
				year: 2025,
				startDate: '2025-08-22',
				endDate: '2025-10-12',
				format: '1v1',
				status: 'completed',
				standings: [
					{
						placement: '1st',
						placementRank: 1,
						players: [{ uid: 406407, username: 'Asore' }]
					},
					{
						placement: 'Top 8',
						placementRank: 8,
						players: [{ uid: 777, username: 'Quarterfinalist' }],
						badgeGrant: {
							title: 'Dark Horse Quarterfinalist',
							shortLabel: 'DH • ODDT 17'
						}
					}
				],
				staff: [
					{
						role: 'Host',
						players: [{ uid: 42, username: 'Mysterken' }],
						grantsBadge: true
					},
					{
						role: 'Referee',
						players: [{ uid: 43, username: 'SiXiG' }],
						grantsBadge: true
					},
					{
						role: 'Streamer',
						players: [{ uid: 44, username: 'NeroYuki' }],
						grantsBadge: true
					},
					{
						role: 'Commentator',
						players: [
							{ uid: 45, username: 'Dynoblade' },
							{ uid: 43, username: 'SiXiG' }
						],
						grantsBadge: true
					}
				]
			})
		);

		fs.writeFileSync(
			badgesFile,
			JSON.stringify([
				{
					id: 'hub-founder',
					title: 'osudroid-hub Founder',
					shortLabel: 'FOUNDER',
					description: 'Creator of osudroid-hub',
					category: 'special',
					accentColor: '#ec4899',
					recipients: [{ uid: 42, awardedAt: '2025-01-01' }]
				}
			])
		);
	});

	afterEach(() => {
		configureTournamentsDir(path.resolve('data/tournaments'));
		configureBadgesPath(path.resolve('data/badges.json'));
		fs.rmSync(tempDir, { recursive: true, force: true });
	});

	it('describes badges in the requested language', () => {
		const [english] = getPlayerBadges(406407);
		const [french] = getPlayerBadges(406407, undefined, undefined, 'fr');
		expect(english?.title).toContain('Champion');
		expect(french?.description).toContain('osu!droid 17th Discord Tournament');
		expect(french?.description).not.toBe(english?.description);
		expect(french?.id).toBe(english?.id);

		const [referee] = getPlayerBadges(43, undefined, undefined, 'fr');
		expect(referee?.title).toContain('Arbitrage');
	});

	it('auto-grants tournament champion, custom standing, and role-specific staff badges', () => {
		const championBadges = getPlayerBadges(406407);
		expect(championBadges).toHaveLength(1);
		expect(championBadges[0]).toMatchObject({
			id: 'tournament-oddt-17-1st',
			shortLabel: '1ST • ODDT 17',
			category: 'tournament',
			href: '/tournaments/oddt-17'
		});

		const customStandingBadges = getPlayerBadges(777);
		expect(customStandingBadges[0]).toMatchObject({
			title: 'Dark Horse Quarterfinalist',
			shortLabel: 'DH • ODDT 17'
		});

		const siXiGBadges = getPlayerBadges(43);
		expect(siXiGBadges).toHaveLength(1);
		expect(siXiGBadges[0].shortLabel).toBe('STAFF • ODDT 17');
		expect(siXiGBadges[0].description).toContain('Referee, Commentator');
		expect(getPlayerBadges(44)[0].shortLabel).toBe('STREAM • ODDT 17');
		expect(getPlayerBadges(45)[0].shortLabel).toBe('COMM • ODDT 17');
	});

	it('combines staff, role flags, and curated custom badges', () => {
		const badges = getPlayerBadges(42, 'Mysterken', {
			CoreDeveloper: true,
			Supporter: true
		});

		expect(badges.map((b) => b.id)).toEqual([
			'tournament-oddt-17-staff',
			'role-core-developer',
			'role-supporter',
			'hub-founder'
		]);
		expect(badges[0].shortLabel).toBe('HOST • ODDT 17');
		expect(badges[0].href).toBe('/tournaments/oddt-17?tab=staff#staff=Mysterken');
		expect(getPlayerBadges(406407, 'Asore')[0].href).toBe('/tournaments/oddt-17#standings=Asore');
	});
});
