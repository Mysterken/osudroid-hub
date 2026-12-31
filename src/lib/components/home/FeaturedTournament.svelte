<script lang="ts">
	import TournamentArt from '#lib/components/tournaments/TournamentArt.svelte';
	import TournamentTags from '#lib/components/tournaments/TournamentTags.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { formatDate } from '#lib/utils/format.ts';
	import type { HomeTournament } from '#lib/utils/homeTournaments.ts';
	import { localHref } from '#lib/utils/localHref.ts';
	import { ChevronRightIcon } from '@lucide/svelte';

	let { tournament }: { tournament: HomeTournament } = $props();

	const facts = $derived(
		[
			tournament.status === 'completed' &&
				tournament.endDate &&
				m.tournament_ended({ date: formatDate(tournament.endDate) }),
			tournament.playerCount && m.tournament_players({ count: tournament.playerCount }),
			tournament.mapCount && m.maps_count({ count: tournament.mapCount })
		].filter(Boolean)
	);
	const action = $derived(
		tournament.status === 'completed'
			? m.home_see_results()
			: tournament.round
				? m.home_round_under_way({ round: tournament.round })
				: m.home_see_tournament()
	);
</script>

<a
	href={localHref(`/tournaments/${tournament.slug}`)}
	class="group flex grow flex-col overflow-hidden rounded-xl border border-[#3C3C3C] transition-colors hover:border-pink-400/60"
>
	<div
		class="relative flex min-h-25 overflow-hidden grow flex-col justify-between gap-4 p-3 tablet-sm:min-h-41 tablet-sm:p-4 desktop-sm:min-h-35"
	>
		<TournamentArt bannerUrl={tournament.bannerUrl} accentColor={tournament.accentColor} eager />
		<span class="relative">
			<TournamentTags format={tournament.format} status={tournament.status} />
		</span>
		<span class="art-shade">
			<span
				class="block text-lg leading-tight font-bold text-white wrap-anywhere tablet-sm:text-xl"
			>
				{tournament.name}
			</span>
			<span class="mt-1 block text-xs text-gray-200 tablet-sm:text-[13px]">
				{facts.join(' · ')}
			</span>
		</span>
	</div>
	<span
		class="flex min-h-9 items-center justify-between gap-3 bg-[#E5E5E5] px-3 py-1.5 text-[13px] font-semibold text-black group-hover:bg-[#D2D2D2] tablet-sm:px-4"
	>
		{action}
		<ChevronRightIcon size={18} class="shrink-0" aria-hidden="true" />
	</span>
</a>
