import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Tournament, TournamentMatch } from '#lib/models/tournament.ts';
import { getOrRenderMatchOgImage } from '#lib/services/og/matchOgImage.ts';

vi.mock('#lib/utils/httpClient.ts', () => ({
	httpGetBuffer: vi.fn().mockRejectedValue(new Error('offline in unit test'))
}));

const sampleMatch: TournamentMatch = {
	id: 'GF-1',
	round: 'Grand Finals',
	teamA: 'Asore',
	teamB: 'MG_Hypervisk',
	countryA: 'RU',
	countryB: 'BR',
	scoreA: 8,
	scoreB: 4,
	date: '19/10/2025 12:00',
	maps: [{ slot: 'NM1' }, { slot: 'TB' }]
};

const sampleTournament: Tournament = {
	slug: 'oddt-17',
	name: 'osu!droid 17th Discord Tournament',
	shortName: 'ODDT 17',
	edition: 17,
	year: 2025,
	startDate: '2025-08-22',
	endDate: '2025-10-12',
	format: '1v1',
	status: 'completed',
	accentColor: '#ec4899',
	links: {},
	staff: [],
	qualifiers: [],
	teamQualifiers: [],
	standings: [],
	mappools: [],
	matches: [sampleMatch]
};

describe('getOrRenderMatchOgImage', () => {
	let tempDir: string | null = null;
	const originalEnv = process.env.OG_CACHE_DIR;

	afterEach(() => {
		if (originalEnv === undefined) delete process.env.OG_CACHE_DIR;
		else process.env.OG_CACHE_DIR = originalEnv;

		if (tempDir) {
			fs.rmSync(tempDir, { recursive: true, force: true });
			tempDir = null;
		}
	});

	it('renders a valid 1200x630 PNG and caches it to disk', async () => {
		tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odp-og-test-'));
		process.env.OG_CACHE_DIR = tempDir;

		const png = await getOrRenderMatchOgImage(sampleTournament, sampleMatch);

		// PNG magic header: 89 50 4E 47 0D 0A 1A 0A
		expect(png.subarray(0, 8)).toEqual(
			Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
		);
		// IHDR width & height at bytes 16..24
		expect(png.readUInt32BE(16)).toBe(1200);
		expect(png.readUInt32BE(20)).toBe(630);

		const cacheDir = path.join(tempDir, 'tournaments', 'oddt-17');
		const files = fs.readdirSync(cacheDir);
		expect(files.length).toBe(1);
		expect(files[0]).toMatch(/^GF-1-[a-f0-9]+\.png$/);

		// Second call hits disk cache
		const cachedPng = await getOrRenderMatchOgImage(sampleTournament, sampleMatch);
		expect(cachedPng.equals(png)).toBe(true);

		// Updating match score produces a new fingerprinted PNG and prunes the old one
		const updatedMatch: TournamentMatch = { ...sampleMatch, scoreA: 9 };
		const updatedPng = await getOrRenderMatchOgImage(sampleTournament, updatedMatch);
		expect(updatedPng.equals(png)).toBe(false);

		const updatedFiles = fs.readdirSync(cacheDir);
		expect(updatedFiles.length).toBe(1);
		expect(updatedFiles[0]).not.toBe(files[0]);
		expect(updatedFiles[0]).toMatch(/^GF-1-[a-f0-9]+\.png$/);
	});
});
