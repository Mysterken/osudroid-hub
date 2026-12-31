import { describe, expect, it } from 'vitest';
import { darknessForPixels, LIGHT_COVER_DARKNESS, NORMAL_DARKNESS } from './coverTone.ts';

const pixels = (...colours: number[][]) => colours.flatMap(([r, g, b, a = 255]) => [r, g, b, a]);

describe('darknessForPixels', () => {
	it('keeps the normal layer on a dark or mid cover', () => {
		expect(darknessForPixels(pixels([10, 12, 40], [128, 128, 128]))).toBe(NORMAL_DARKNESS);
	});

	it('darkens a white cover, or one with a white area', () => {
		expect(darknessForPixels(pixels([255, 255, 255]))).toBe(LIGHT_COVER_DARKNESS);
		expect(darknessForPixels(pixels([0, 0, 0], [240, 240, 240]))).toBe(LIGHT_COVER_DARKNESS);
	});

	it('counts a bright yellow as light and a saturated blue as dark', () => {
		expect(darknessForPixels(pixels([255, 230, 0]))).toBe(LIGHT_COVER_DARKNESS);
		expect(darknessForPixels(pixels([0, 0, 255]))).toBe(NORMAL_DARKNESS);
	});

	it('ignores what is transparent', () => {
		expect(darknessForPixels(pixels([255, 255, 255, 0]))).toBe(NORMAL_DARKNESS);
	});
});
