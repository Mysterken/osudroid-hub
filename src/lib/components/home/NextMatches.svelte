<script lang="ts">
	import Flags from '#lib/components/tournaments/Flags.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { HomeMatch } from '#lib/utils/homeTournaments.ts';
	import { localHref } from '#lib/utils/localHref.ts';
	import { formatSchedule } from '#lib/utils/matchTime.ts';
	import { onMount } from 'svelte';

	let { matches }: { matches: HomeMatch[] } = $props();

	// The server does not know the visitor's time zone
	let now = $state<number>();
	onMount(() => {
		now = Date.now();
	});

	function matchHref({ slug, match }: HomeMatch) {
		const id = match.id ? `&match=${encodeURIComponent(match.id)}` : '';
		return localHref(`/tournaments/${slug}?tab=matches${id}`);
	}
</script>

{#snippet side({ match, format }: HomeMatch, which: 'A' | 'B')}
	<span
		class="flex min-w-0 items-center gap-2 text-sm leading-tight font-semibold text-white {which ===
		'B'
			? 'flex-row-reverse text-right tablet-sm:max-desktop-sm:flex-row tablet-sm:max-desktop-sm:text-left'
			: ''}"
	>
		<Flags players={match[`players${which}`]} countryCode={match[`country${which}`]} {format} />
		<span class="min-w-0 wrap-anywhere">{match[`team${which}`]}</span>
	</span>
{/snippet}

<section
	class="rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] tablet-sm:max-desktop-sm:border-0 tablet-sm:max-desktop-sm:bg-transparent"
>
	<h2
		class="px-3 pt-3 pb-1 text-[13px] font-semibold text-gray-200 tablet-sm:max-desktop-sm:p-0 tablet-sm:max-desktop-sm:pb-3 tablet-sm:max-desktop-sm:text-base desktop-sm:px-4"
	>
		{m.home_next_matches()}
	</h2>
	<ul
		class="tablet-sm:max-desktop-sm:grid tablet-sm:max-desktop-sm:grid-cols-3 tablet-sm:max-desktop-sm:gap-3"
	>
		{#each matches as entry (`${entry.slug}-${entry.match.id}-${entry.start}`)}
			<li
				class="border-[#3C3C3C] not-first:border-t tablet-sm:max-desktop-sm:rounded-xl tablet-sm:max-desktop-sm:border tablet-sm:max-desktop-sm:bg-[#2A2A2A]"
			>
				<!-- eslint-disable svelte/no-navigation-without-resolve -- made with localHref() -->
				<a
					href={matchHref(entry)}
					class="grid min-h-11 grid-cols-[1fr_auto_1fr] items-center gap-2 px-3 py-1.5 hover:bg-[#333] tablet-sm:max-desktop-sm:grid-cols-1 tablet-sm:max-desktop-sm:rounded-xl tablet-sm:max-desktop-sm:p-3.5 desktop-sm:px-4"
				>
					{@render side(entry, 'A')}
					<span
						class="text-center text-[11px] leading-tight text-gray-400 tablet-sm:max-desktop-sm:order-last tablet-sm:max-desktop-sm:border-t tablet-sm:max-desktop-sm:border-[#3C3C3C] tablet-sm:max-desktop-sm:pt-2 tablet-sm:max-desktop-sm:text-left"
					>
						<span class="block tablet-sm:max-desktop-sm:sr-only">vs</span>
						<time datetime={new Date(entry.start).toISOString()}>
							{now === undefined ? ' ' : formatSchedule(entry.start, now)}
						</time>
					</span>
					{@render side(entry, 'B')}
				</a>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
			</li>
		{/each}
	</ul>
</section>
