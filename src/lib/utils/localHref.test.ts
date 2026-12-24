import { describe, expect, it } from 'vitest';
import { localHref } from './localHref.ts';

describe('localHref', () => {
	it('leaves English paths alone and prefixes French ones', () => {
		expect(localHref('/')).toBe('/');
		expect(localHref('/users/1')).toBe('/users/1');
		expect(localHref('/', 'fr')).toBe('/fr');
		expect(localHref('/users/1', 'fr')).toBe('/fr/users/1');
	});

	it('keeps the query and the fragment', () => {
		expect(localHref('/tournaments/x?tab=staff#staff=A%20B', 'fr')).toBe(
			'/fr/tournaments/x?tab=staff#staff=A%20B'
		);
	});

	it('switches paths that already have a language', () => {
		expect(localHref('/fr/tournaments/x?tab=staff', 'en')).toBe('/tournaments/x?tab=staff');
		expect(localHref('/fr', 'en')).toBe('/');
		expect(localHref('/fr/users/1', 'fr')).toBe('/fr/users/1');
	});
});
