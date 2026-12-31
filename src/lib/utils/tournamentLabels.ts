import { m } from '#lib/paraglide/messages.js';
import { getLocale, type Locale } from '#lib/paraglide/runtime.js';

// Placements and staff roles are free text from the archived sheets: the usual ones are
// translated, anything else is shown as written. English always shows the original.

export function formatPlacement(placement: string, locale: Locale = getLocale()): string {
	if (locale === 'en') return placement;
	const ordinal = /^(\d+)(?:st|nd|rd|th)$/i.exec(placement.trim());
	if (ordinal) return ordinal[1] === '1' ? '1er' : `${ordinal[1]}e`;
	switch (placement.trim().toLowerCase()) {
		case 'participant':
		case 'participated':
			return m.placement_participation({}, { locale });
		case 'disqualified':
			return m.placement_disqualified({}, { locale });
		case 'forfeited':
			return m.placement_forfeited({}, { locale });
		default:
			return placement;
	}
}

// The short codes of the archived sheets. "P'" is left as written: nothing says what it means.
const PLACEMENT_CODES: [RegExp, (inputs: object, options: { locale: Locale }) => string][] = [
	[/^(q|ql|qlf|qualify|qualifiers?)$/, m.placement_qualifiers],
	[/^qualified$/, m.placement_qualified],
	[/^unqualified$/, m.placement_unqualified],
	[/^ro?64$/, m.placement_round_of_64],
	[/^ro?32$/, m.placement_round_of_32],
	[/^ro?16$/, m.placement_round_of_16],
	[/^qf$/, m.placement_quarterfinals],
	[/^sf$/, m.placement_semifinals],
	[/^f$/, m.placement_finals],
	[/^p$/, m.placement_participation],
	[/^(ff|forfeit)$/, m.placement_forfeited],
	[/^dq$/, m.placement_disqualified]
];

/** A placement with its code written out, where a player reads their own results. */
export function formatPlacementFull(placement: string, locale: Locale = getLocale()): string {
	const known = PLACEMENT_CODES.find(([pattern]) => pattern.test(placement.trim().toLowerCase()));
	return known ? known[1]({}, { locale }) : formatPlacement(placement, locale);
}

const STAFF_ROLES: [RegExp, (inputs: object, options: { locale: Locale }) => string][] = [
	[/^(tournament )?hosts?(\/organizer)?$/, m.staff_role_host],
	[/^referees?$/, m.staff_role_referee],
	[/^streamers?$/, m.staff_role_streamer],
	[/^commentators?$/, m.staff_role_commentator],
	[/^sponsors?$/, m.staff_role_sponsor],
	[/^map ?pool selectors?$/, m.staff_role_mappool_selector],
	[/^map ?pool testers?$/, m.staff_role_mappool_tester],
	[/^playtesters?$/, m.staff_role_playtester],
	[/^designers?$/, m.staff_role_designer],
	[/^stat\w+ans?$/, m.staff_role_statistician]
];

export function formatStaffRole(role: string, locale: Locale = getLocale()): string {
	if (locale === 'en') return role;
	const known = STAFF_ROLES.find(([pattern]) => pattern.test(role.trim().toLowerCase()));
	return known ? known[1]({}, { locale }) : role;
}

export function formatTournamentStatus(status: string): string {
	if (status === 'upcoming') return m.tournament_status_upcoming();
	if (status === 'ongoing') return m.tournament_status_ongoing();
	return m.tournament_status_completed();
}

/** The sheet formats read the same in every language; a score ranking is a word. */
export function formatTournamentFormat(format: string): string {
	return format === 'ranking' ? m.format_ranking() : format;
}
