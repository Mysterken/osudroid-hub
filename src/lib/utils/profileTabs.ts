/** The views of a player page. `top` is the page without `?tab`, so older links keep working. */
export const PROFILE_VIEWS = [
	'top',
	'recent',
	'first',
	'analytics',
	'medals',
	'tournaments'
] as const;

export type ProfileView = (typeof PROFILE_VIEWS)[number];
export type ProfileTab = 'scores' | 'analytics' | 'medals' | 'tournaments';

export function parseProfileView(value: string | null | undefined): ProfileView {
	return PROFILE_VIEWS.find((view) => view === value) ?? 'top';
}

export function profileTabOf(view: ProfileView): ProfileTab {
	return view === 'top' || view === 'recent' || view === 'first' ? 'scores' : view;
}

/** The query of `view`, keeping any other parameter of the current page. */
export function profileViewSearch(view: ProfileView, current: { toString(): string }): string {
	const params = new URLSearchParams(current.toString());
	if (view === 'top') params.delete('tab');
	else params.set('tab', view);
	const query = params.toString();
	return query ? `?${query}` : '';
}
