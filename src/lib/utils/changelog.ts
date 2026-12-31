import { parse } from 'node-html-parser';

export interface ChangelogSection {
	/** "Added", "Changed", "Fixed"... as written in the file. */
	kind: string;
	html: string;
}

export interface ChangelogRelease {
	/** Undefined for what is not released yet. */
	version?: string;
	/** YYYY-MM-DD */
	date?: string;
	/** The name of the release, without its parentheses. */
	name?: string;
	/** What is said before the first section. */
	intro: string;
	sections: ChangelogSection[];
	changes: number;
}

const HEADING = /^\[([^\]]+)\](?:\s*-\s*(\d{4}-\d{2}-\d{2}))?(?:\s*\((.+)\))?/;
/** What a change is about, in bold at its start. A bold word in a sentence has no colon. */
const TOPIC = /^\s*(?:<strong>)+((?:(?!<\/?strong>).)*):(?:<\/strong>)+\s*/s;

/** The releases of the rendered changelog, without those that have no change yet. */
export function parseChangelog(html: string): ChangelogRelease[] {
	const releases: ChangelogRelease[] = [];

	const start = (heading: string) => {
		const [, version, date, name] = HEADING.exec(heading.trim()) ?? [];
		releases.push({
			version: version === 'Unreleased' ? undefined : (version ?? heading.trim()),
			date,
			name,
			intro: '',
			sections: [],
			changes: 0
		});
	};

	const read = (parent: ReturnType<typeof parse>) => {
		for (const node of parent.children) {
			const release = releases.at(-1);
			const section = release?.sections.at(-1);
			if (node.tagName === 'H2') start(node.text);
			else if (node.tagName === 'DETAILS') {
				// Older releases are folded in the file
				start(node.querySelector('summary')?.text ?? '');
				read(node);
			} else if (!release || node.tagName === 'BR' || node.tagName === 'SUMMARY') continue;
			else if (node.tagName === 'H3') release.sections.push({ kind: node.text.trim(), html: '' });
			else if (!section) release.intro += node.outerHTML;
			else {
				const items = node.tagName === 'UL' ? node.children : [];
				for (const item of items) {
					const [found, topic] = TOPIC.exec(item.innerHTML) ?? [];
					if (!found) continue;
					const text = item.innerHTML.slice(found.length);
					item.innerHTML = `<b>${topic}<i>:</i></b> <div>${text}</div>`;
				}
				release.changes += items.length;
				section.html += node.outerHTML;
			}
		}
	};
	read(parse(html));

	return releases.filter((release) => release.intro || release.sections.length);
}
