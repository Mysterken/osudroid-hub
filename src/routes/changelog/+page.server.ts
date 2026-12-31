import { render } from 'svelte/server';
import type { ChangelogRelease } from '#lib/utils/changelog.ts';
import { parseChangelog } from '#lib/utils/changelog.ts';
import type { PageServerLoad } from './$types';

// @ts-expect-error - md file
import ChangelogContent from '../../../CHANGELOG.md';

let releases: ChangelogRelease[] | undefined;

export const load: PageServerLoad = () => {
	releases ??= parseChangelog(render(ChangelogContent).body);
	return { releases };
};
