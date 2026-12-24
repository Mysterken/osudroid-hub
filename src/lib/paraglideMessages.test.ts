import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json' with { type: 'json' };
import fr from '../../messages/fr.json' with { type: 'json' };

const inputs = (message: unknown) =>
	[...new Set(JSON.stringify(message).match(/\{\w+\}/g) ?? [])].sort();

describe('translations', () => {
	it('has every message in every language', () => {
		expect(Object.keys(fr)).toEqual(Object.keys(en));
	});

	it('uses the same inputs in every language', () => {
		for (const [key, message] of Object.entries(en)) {
			expect(inputs(fr[key as keyof typeof fr]), key).toEqual(inputs(message));
		}
	});
});
