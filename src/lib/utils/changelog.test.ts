import { describe, expect, it } from 'vitest';
import { parseChangelog } from './changelog.ts';

const HTML = `<h1>Changelog</h1><p>About this file.</p>
<h2>[Unreleased]</h2>
<h3>Fixed</h3><ul><li><strong><strong>Scores:</strong></strong> a <strong>bold</strong> fix.</li><li>Another <code>fix</code>.</li></ul>
<br>
<h2>[1.1.0] - 2026-02-03 (The "Second" Update)</h2>
<h3>Added</h3><ul><li><strong>Pages:</strong><ul><li>One.</li><li>Two.</li></ul></li></ul>
<h3>Changed</h3><ul><li>Colours.</li></ul>
<details><summary><b>[1.0.0] - 2026-01-02</b></summary><p>Welcome!</p><h3>Added</h3><ul><li>All.</li></ul></details>`;

describe('parseChangelog', () => {
	const releases = parseChangelog(HTML);

	it('reads the version, date and name of each release, folded ones too', () => {
		expect(releases.map(({ version, date, name }) => [version, date, name])).toEqual([
			[undefined, undefined, undefined],
			['1.1.0', '2026-02-03', 'The "Second" Update'],
			['1.0.0', '2026-01-02', undefined]
		]);
	});

	it('keeps the sections in order and counts the changes, not their details', () => {
		expect(releases[1].sections.map(({ kind }) => kind)).toEqual(['Added', 'Changed']);
		expect(releases.map(({ changes }) => changes)).toEqual([2, 2, 1]);
	});

	it('sets apart what a change is about', () => {
		expect(releases[0].sections[0].html).toBe(
			'<ul><li><b>Scores<i>:</i></b> <div>a <strong>bold</strong> fix.</div></li><li>Another <code>fix</code>.</li></ul>'
		);
	});

	it('keeps an introduction and leaves out the text about the file', () => {
		expect(releases[2].intro).toBe('<p>Welcome!</p>');
		expect(JSON.stringify(releases)).not.toContain('About this file');
	});

	it('leaves out a release without changes', () => {
		expect(parseChangelog('<h2>[Unreleased]</h2><h2>[1.0.0]</h2><p>Hi</p>')).toHaveLength(1);
	});
});
