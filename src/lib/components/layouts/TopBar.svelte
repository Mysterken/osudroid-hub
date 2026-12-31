<script lang="ts">
	import { page } from '$app/state';
	import SearchBar from '#lib/components/ui/SearchBar.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { localHref } from '#lib/utils/localHref.ts';
	import { ChartNoAxesColumnIcon, MedalIcon, TrophyIcon } from '@lucide/svelte';

	const LINKS = [
		{ path: '/leaderboard', label: m.leaderboard(), Icon: ChartNoAxesColumnIcon },
		{ path: '/tournaments', label: m.tournaments(), Icon: TrophyIcon },
		{ path: '/medals', label: m.medals(), Icon: MedalIcon }
	] as const;

	const route = $derived(page.route.id);

	function currentOf(path: string): 'page' | 'true' | undefined {
		if (route === path) return 'page';
		// A tournament belongs to the list; a beatmap is not part of the player leaderboard
		return path === '/tournaments' && route === '/tournaments/[slug]' ? 'true' : undefined;
	}

	let hidden = $state(false);
	let lastScrollY = 0;

	function handleScroll() {
		hidden = scrollY > lastScrollY && scrollY > 80;
		lastScrollY = scrollY;
	}
</script>

<svelte:window onscroll={handleScroll} />

<!-- Slides away while scrolling down, except on a desktop, and comes back with keyboard focus -->
<header
	class="sticky top-0 z-50 border-b border-[#3C3C3C] bg-[#1E1E1E] transition-transform duration-300 ease-in-out focus-within:translate-y-0 desktop-sm:translate-y-0 {hidden
		? '-translate-y-full'
		: 'translate-y-0'}"
>
	<div
		class="mx-auto flex w-full max-w-[1328px] flex-wrap items-center gap-x-2.5 px-3 pt-2 tablet-sm:h-16 tablet-sm:flex-nowrap tablet-sm:gap-x-4 tablet-sm:px-5 tablet-sm:pt-0 desktop-sm:gap-x-6 desktop-sm:px-16"
	>
		<a href={localHref('/')} class="size-8 shrink-0" aria-label={m.home()}>
			<img src="/favicon.png" alt={m.logo_alt()} class="size-full object-contain" />
		</a>

		<div class="flex min-w-0 grow basis-0 desktop-sm:max-w-140"><SearchBar /></div>

		<nav
			aria-label={m.site_sections()}
			class="flex w-full justify-around tablet-sm:ml-auto tablet-sm:h-full tablet-sm:w-auto tablet-sm:gap-4 desktop-sm:gap-6"
		>
			{#each LINKS as { path, label, Icon } (path)}
				{const current = $derived(currentOf(path))}
				<a
					href={localHref(path)}
					aria-current={current}
					class="flex items-center gap-1.5 border-b-2 px-1 pt-3 pb-2.5 text-[13px] font-semibold whitespace-nowrap transition-colors tablet-sm:pt-0.5 tablet-sm:pb-0 tablet-sm:text-sm {current
						? 'border-pink-600 text-white'
						: 'border-transparent text-gray-400 hover:text-white'}"
				>
					<Icon size={16} aria-hidden="true" />
					{label}
				</a>
			{/each}
		</nav>
	</div>
</header>
