import { describe, expect, it } from 'vitest';
import { convertTitleToBeatmapMetadata, parseModsArray, playUtils } from './playUtils.ts';

describe('playUtils', () => {
	it('recognises a saved "everything is no-mod" breakdown as made up', () => {
		const bucket = { count: 90, ppCount: 0, totalPp: 0, avgPp: 0 };
		const modded = [{ Mods: ['HD'] }];
		const noMod = [{ Mods: ['NM'] }];

		// Fewer than the play count: later syncs skip rows without mods
		expect(playUtils.isUnknownModBreakdown({ NM: bucket }, modded)).toBe(true);
		expect(playUtils.isUnknownModBreakdown({ NM: bucket }, noMod)).toBe(false);
		expect(playUtils.isUnknownModBreakdown({ NM: bucket, HD: bucket }, modded)).toBe(false);
		expect(playUtils.isUnknownModBreakdown({}, modded)).toBe(true);
	});

	it('parses standard, .osu, and underscore-separated beatmap filenames', () => {
		expect(
			convertTitleToBeatmapMetadata('EGOIST - Ame, Kimi o Tsurete (Speed up ver.) (xAsuna) [Pedri]')
		).toEqual({
			songArtist: 'EGOIST',
			songTitle: 'Ame, Kimi o Tsurete (Speed up ver.)',
			mapper: 'xAsuna',
			difficulty: 'Pedri'
		});

		expect(convertTitleToBeatmapMetadata('Artist - Song (Mapper) [Diff].osu')).toEqual({
			songArtist: 'Artist',
			songTitle: 'Song',
			mapper: 'Mapper',
			difficulty: 'Diff'
		});

		expect(
			convertTitleToBeatmapMetadata('xi_-_FREEDOM_DiVE_(Nakagawa-Kanon)_[FOUR_DIMENSIONS]')
		).toEqual({
			songArtist: 'xi',
			songTitle: 'FREEDOM DiVE',
			mapper: 'Nakagawa-Kanon',
			difficulty: 'FOUR DIMENSIONS'
		});
	});

	it('calculates raw and weighted total PP', () => {
		expect(playUtils.calculateRawPP(null, 1)).toBe(0);
		expect(playUtils.calculateRawPP(400, 1)).toBe(400);
		expect(playUtils.calculateRawPP(400, 2)).toBeCloseTo(380);

		const total = playUtils.calculateTotalPP([400, 500]);
		expect(total).toBeCloseTo(500 + 400 * 0.95, 3);

		// osu!droid caps weighted PP at the top 100 unique beatmaps with no Bonus PP
		const hundredPlusOne = [...Array.from({ length: 100 }, () => 100), 50];
		const expectedTop100 = Array.from({ length: 100 }, (_, i) => 100 * Math.pow(0.95, i)).reduce(
			(a, b) => a + b,
			0
		);
		expect(playUtils.calculateTotalPP(hundredPlusOne)).toBeCloseTo(expectedTop100, 3);
	});

	it('maps long mod names and aliases bidirectionally', () => {
		expect(playUtils.convertLongModNameToAlias('None')).toBe('NM');
		expect(playUtils.convertLongModNameToAlias('Hidden')).toBe('HD');
		expect(playUtils.convertLongModNameToAlias('x1.25')).toBe('x1.25');

		expect(playUtils.convertAliasToLongModName('NM')).toBe('None');
		expect(playUtils.convertAliasToLongModName('HF')).toBe('HalfTime');
		expect(playUtils.convertAliasToLongModName('DT')).toBe('DoubleTime');
	});

	it('parses play details strings and mod arrays', () => {
		expect(
			playUtils.convertStringIntoPlayDetails(
				'2025-04-01 12:34:56 / pp: 350 / score: 1,234,567 / mod: Hidden, DoubleTime/ combo: 850 x / accuracy: 99.12%'
			)
		).toEqual({
			date: '2025-04-01 12:34:56',
			score: 1234567,
			mods: ['HD', 'DT'],
			combo: 850,
			accuracy: 99.12
		});

		expect(parseModsArray([])).toEqual(['NM']);
		// Upstream leaves mods out of most score rows: that is unknown, not "no mod"
		expect(parseModsArray(null)).toEqual([]);
		expect(
			parseModsArray([{ acronym: 'HD' }, { acronym: 'DT', settings: { rateMultiplier: 1.5 } }])
		).toEqual(['HD', 'DT', 'x1.5']);
	});
});
