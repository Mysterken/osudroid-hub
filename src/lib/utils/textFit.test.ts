import { describe, expect, it } from 'vitest';
import { fitStyle, textEms, wrapEms } from './textFit.ts';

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

describe('wrapEms', () => {
	const whole = (text: string) => textEms(text) * 1.02;

	it('is the whole text on one line', () => {
		expect(wrapEms(1, ['one two three'])).toBeCloseTo(whole('one two three'), 0);
	});

	it('breaks between words, so two lines need more than half of one', () => {
		const two = wrapEms(2, ['aaaaaaaa bb cc']);
		expect(two).toBeCloseTo(whole('aaaaaaaa'), 0);
		expect(two).toBeGreaterThan(wrapEms(1, ['aaaaaaaa bb cc']) / 2);
	});

	it('breaks CJK between any two signs, but never inside a word', () => {
		expect(wrapEms(3, ['残酷な天使のテーゼ'])).toBeCloseTo(3 * 1.02, 0);
		expect(wrapEms(2, ['a'.repeat(40)])).toBeCloseTo(whole('a'.repeat(40)), 0);
	});

	it('joins the pieces with a space', () => {
		expect(wrapEms(1, ['abc'], ['def', true])).toBeCloseTo(
			(textEms('abc') + textEms(' def', true)) * 1.02,
			0
		);
	});
});
