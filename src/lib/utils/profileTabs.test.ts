import { describe, expect, it } from 'vitest';
import { parseProfileView, profileTabOf, profileViewSearch } from './profileTabs.ts';

describe('profile tabs in the URL', () => {
	it('reads the view, falling back to the top plays', () => {
		expect(parseProfileView('medals')).toBe('medals');
		expect(parseProfileView(null)).toBe('top');
		expect(parseProfileView('nonsense')).toBe('top');
	});

	it('groups the three score lists under one tab', () => {
		expect(['top', 'recent', 'first'].map((v) => profileTabOf(parseProfileView(v)))).toEqual([
			'scores',
			'scores',
			'scores'
		]);
		expect(profileTabOf('analytics')).toBe('analytics');
	});

	it('writes the view and leaves the plain page without a query', () => {
		const current = new URLSearchParams('tab=recent&utm=x');
		expect(profileViewSearch('first', current)).toBe('?tab=first&utm=x');
		expect(profileViewSearch('top', new URLSearchParams('tab=medals'))).toBe('');
		expect(current.get('tab')).toBe('recent');
	});
});
