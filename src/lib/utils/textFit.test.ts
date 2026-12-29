import { describe, expect, it } from 'vitest';
import { fitStyle, textEms } from './textFit.ts';

describe('textEms', () => {
	it('counts CJK as one em a character, wider than Latin', () => {
		expect(textEms('残酷な天使のテーゼ')).toBe(9);
		expect(textEms('좋은 날')).toBeCloseTo(3.26, 2);
		expect(textEms('abcdefghi')).toBeLessThan(9);
	});

	it('gives bold text more room', () => {
		expect(textEms('Sky of Twilight', true)).toBeGreaterThan(textEms('Sky of Twilight'));
	});

	it('counts a letter outside ASCII and an emoji once', () => {
		expect(textEms('é')).toBeCloseTo(0.63);
		expect(textEms('🎵')).toBe(1);
	});
});

describe('fitStyle', () => {
	it('adds up the pieces of a line', () => {
		expect(fitStyle(['abc'], ['def', true])).toBe(
			`--ems: ${((textEms('abc') + textEms('def', true)) * 1.02).toFixed(2)}`
		);
	});

	it('never divides by zero', () => {
		expect(fitStyle([''])).toBe('--ems: 1.00');
	});
});
