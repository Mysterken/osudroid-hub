<script lang="ts">
	import { page } from '$app/state';
	import { m } from '#lib/paraglide/messages.js';
	import { profileViewSearch, type ProfileTab, type ProfileView } from '#lib/utils/profileTabs.ts';

	let { tabs, active }: { tabs: ProfileTab[]; active: ProfileTab } = $props();

	const TABS: Record<ProfileTab, { label: () => string; view: ProfileView }> = {
		scores: { label: m.profile_tab_scores, view: 'top' },
		analytics: { label: m.profile_tab_analytics, view: 'analytics' },
		medals: { label: m.medals, view: 'medals' },
		tournaments: { label: m.tournaments, view: 'tournaments' }
	};

	const href = (view: ProfileView) =>
		`${page.url.pathname}${profileViewSearch(view, page.url.searchParams)}`;

	// Arrows move between tabs; Enter or Space opens the focused one, so history gets no noise
	function keydown(event: KeyboardEvent) {
		const current = event.currentTarget as HTMLElement;
		const all = [...current.parentElement!.querySelectorAll<HTMLElement>('[role="tab"]')];
		const index = all.indexOf(current);
		const next = {
			ArrowRight: (index + 1) % all.length,
			ArrowLeft: (index - 1 + all.length) % all.length,
			Home: 0,
			End: all.length - 1
		}[event.key];
		if (next !== undefined) {
			event.preventDefault();
			all[next].focus();
		} else if (event.key === ' ') {
			event.preventDefault();
			current.click();
		}
	}
</script>

<div
	role="tablist"
	aria-label={m.profile_tabs_label()}
	class="flex justify-between gap-1 overflow-x-auto border-b border-[#3C3C3C] tablet-sm:justify-start tablet-sm:gap-5"
>
	{#each tabs as tab (tab)}
		{const selected = $derived(tab === active)}
		<!-- eslint-disable svelte/no-navigation-without-resolve -- the current page with another query -->
		<a
			id="profile-tab-{tab}"
			role="tab"
			aria-selected={selected}
			aria-controls={selected ? `profile-panel-${tab}` : undefined}
			tabindex={selected ? 0 : -1}
			href={href(TABS[tab].view)}
			data-sveltekit-reset="false"
			data-sveltekit-preload-data="false"
			onkeydown={keydown}
			class="border-b-2 px-1 py-3 text-[13px] font-bold phone-lg:px-2 phone-lg:text-sm whitespace-nowrap {selected
				? 'border-pink-600 text-white'
				: 'border-transparent text-gray-400 hover:text-white'}"
		>
			{TABS[tab].label()}
		</a>
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
	{/each}
</div>
