import { afterEach, describe, expect, it } from 'vitest';
import { overwriteGetLocale } from '#lib/paraglide/runtime.js';
import { formatDate } from './format.ts';

const originalTimeZone = process.env.TZ;

describe('formatDate', () => {
	afterEach(() => {
		if (originalTimeZone === undefined) delete process.env.TZ;
		else process.env.TZ = originalTimeZone;
		overwriteGetLocale(() => 'en');
	});

	it.each(['America/Los_Angeles', 'UTC', 'Pacific/Kiritimati'])(
		'keeps the calendar day of a date without a time in %s',
		(timeZone) => {
			process.env.TZ = timeZone;
			overwriteGetLocale(() => 'en');
			expect(formatDate('2026-12-01')).toBe('Dec 1, 2026');
			overwriteGetLocale(() => 'fr');
			expect(formatDate('2026-12-01')).toBe('1 déc. 2026');
		}
	);

	it('shows a moment in the local time zone', () => {
		process.env.TZ = 'America/Los_Angeles';
		overwriteGetLocale(() => 'en');
		expect(formatDate('2026-12-01T02:00:00Z')).toBe('Nov 30, 2026');
	});

	it('shows text that is not a date as it is', () => {
		expect(formatDate('TBA')).toBe('TBA');
	});
});
