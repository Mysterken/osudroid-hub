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

	it('gives one key to a mod set however it is ordered, without replay markers', () => {
		const { normalizeModKey } = playUtils;

		for (const key of ['HDNCCSx1.2', 'NCRV6HDCSx1.2', 'CSHDRV6NCx1.2']) {
			expect(normalizeModKey(key)).toBe('HDNCCSx1.2');
		}
		expect(normalizeModKey('HRHD')).toBe(normalizeModKey('HDHR'));
		expect(normalizeModKey('PRV2HD')).toBe(normalizeModKey('HDV2PR'));
		expect(normalizeModKey('RV6')).toBe('NM');
		expect(normalizeModKey('None')).toBe('NM');
		// Speeds that differ are different settings
		expect(normalizeModKey('CSHDx1.3')).not.toBe(normalizeModKey('CSHDx1.25'));
		expect(normalizeModKey('CSHDx1.3')).not.toBe(normalizeModKey('HD'));
	});

	it('merges saved buckets and their average PP', () => {
		expect(
			playUtils.mergeModStats([
				['HDHR', { count: 3, ppCount: 2, totalPp: 200, avgPp: 100 }],
				['HRRV6HD', { count: 1, ppCount: 1, totalPp: 400, avgPp: 400 }]
			])
		).toEqual({ HDHR: { count: 4, ppCount: 3, totalPp: 600, avgPp: 200 } });
	});

	it('knows when a breakdown leaves some plays out', () => {
		const mods = { HD: { count: 9, ppCount: 0, totalPp: 0, avgPp: 0 } };

		expect(playUtils.isPartialModBreakdown(mods, 9, [])).toBe(false);
		expect(playUtils.isPartialModBreakdown(mods, 10, [])).toBe(true);
		expect(playUtils.isPartialModBreakdown({}, 10, [])).toBe(true);
		expect(playUtils.isPartialModBreakdown({}, 0, [])).toBe(false);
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

describe('formatModsLabel', () => {
	it('leaves replay version markers out and keeps real mods', () => {
		const mods = [{ acronym: 'HR' }, { acronym: 'HD' }, { acronym: 'RV6' }];
		expect(playUtils.formatModsLabel(mods)).toBe('HRHD');
		expect(playUtils.formatModsLabel(['DT', 'x1.3'])).toBe('DTx1.3');
		expect(playUtils.formatModsLabel('NCRV6HD')).toBe('NCHD');
	});

	it('shows a score with only a marker like one without mods', () => {
		for (const mods of [[{ acronym: 'RV6' }], ['NM'], [], 'RV6', undefined]) {
			expect(playUtils.formatModsLabel(mods)).toBe('');
		}
	});
});
