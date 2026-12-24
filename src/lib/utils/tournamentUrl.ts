import type { Tournament, TournamentMatch } from '#lib/models/tournament.ts';

export type TournamentTab = 'standings' | 'matches' | 'mappools' | 'qualifiers' | 'staff';

export interface TournamentView {
	tab: TournamentTab;
	match: TournamentMatch | null;
	/** Matches layout; the default is the bracket. */
	matchesView: 'bracket' | 'list';
	/** Qualifiers table; falls back to whichever table the tournament has. */
	qualifiersView: 'individual' | 'team';
	/** Round slug from the URL (see `roundSlug`), or null when none is selected. */
	round: string | null;
	/** Lowercased name to highlight, taken from `#standings=Name` style fragments. */
	highlight: string | null;
}

interface TournamentUrlParams {
	tab?: TournamentTab | null;
	view?: string | null;
	round?: string | null;
	match?: string | null;
}

const PARAM_ORDER = ['tab', 'view', 'round', 'match'] as const;

const HASH_TABS: Record<string, TournamentTab> = {
	staff: 'staff',
	standings: 'standings',
	player: 'standings',
	matches: 'matches',
	match: 'matches',
	mappools: 'mappools',
	qualifiers: 'qualifiers'
};

export function roundSlug(round: string): string {
	return round
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, '-')
		.replace(/^-+|-+$/g, '');
}

function hasTab(tournament: Tournament, tab: TournamentTab): boolean {
	if (tab === 'standings') return true;
	if (tab === 'qualifiers') {
		return Boolean(tournament.qualifiers?.length || tournament.teamQualifiers?.length);
	}
	return Boolean(tournament[tab]?.length);
}

function parseHash(rawHash: string): { key: string; value: string } {
	const [key, ...rest] = rawHash.replace(/^#/, '').split('=');
	const value = rest.join('=');
	try {
		return { key: key.toLowerCase(), value: decodeURIComponent(value).trim() };
	} catch {
		return { key: key.toLowerCase(), value: value.trim() };
	}
}

/**
 * Read which part of a tournament page a URL points at. `?tab=` wins over the older `#tab`
 * fragments because the server never sees fragments, so the first render stays correct.
 */
export function parseTournamentUrl(
	tournament: Tournament,
	params: Pick<URLSearchParams, 'get'>,
	rawHash = ''
): TournamentView {
	const hash = parseHash(rawHash);
	const hashTab = Object.hasOwn(HASH_TABS, hash.key) ? HASH_TABS[hash.key] : undefined;

	const matchId = (params.get('match')?.trim() || (hash.key === 'match' ? hash.value : ''))
		.trim()
		.toLowerCase();
	const match = matchId
		? ((tournament.matches ?? []).find((m) => m.id?.toLowerCase() === matchId) ?? null)
		: null;

	const tabParam = params.get('tab')?.trim().toLowerCase();
	const tab =
		[tabParam, hashTab, match ? 'matches' : undefined].find(
			(candidate): candidate is TournamentTab =>
				candidate !== undefined &&
				Object.values(HASH_TABS).includes(candidate as TournamentTab) &&
				hasTab(tournament, candidate as TournamentTab)
		) ?? 'standings';

	const view = params.get('view')?.trim().toLowerCase();
	const hasIndividual = Boolean(tournament.qualifiers?.length);
	const hasTeam = Boolean(tournament.teamQualifiers?.length);

	return {
		tab,
		match,
		matchesView: view === 'list' ? 'list' : 'bracket',
		qualifiersView: hasTeam && (view === 'team' || !hasIndividual) ? 'team' : 'individual',
		round: roundSlug(params.get('round') ?? '') || null,
		highlight:
			hash.value && hash.key !== 'match' && hash.key !== 'matches' && hashTab === tab
				? hash.value.toLowerCase()
				: null
	};
}

/**
 * Build the query string for a tournament page. Unrelated parameters are kept, and the
 * tournament ones are written in a fixed order with defaults left out.
 */
export function buildTournamentSearch(
	current: Pick<URLSearchParams, 'toString'>,
	{ tab, view, round, match }: TournamentUrlParams
): string {
	const next = new URLSearchParams(current.toString());
	for (const name of PARAM_ORDER) next.delete(name);
	const values = { tab: tab === 'standings' ? null : tab, view, round, match };
	for (const name of PARAM_ORDER) {
		const value = values[name];
		if (value) next.set(name, value);
	}
	const search = next.toString();
	return search ? `?${search}` : '';
}
