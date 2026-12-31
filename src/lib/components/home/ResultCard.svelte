<script lang="ts">
	import Flags from '#lib/components/tournaments/Flags.svelte';
	import TournamentArt from '#lib/components/tournaments/TournamentArt.svelte';
	import type { HomeTournament } from '#lib/utils/homeTournaments.ts';
	import { localHref } from '#lib/utils/localHref.ts';
	import { formatPlacement } from '#lib/utils/tournamentLabels.ts';

	let { tournament }: { tournament: HomeTournament } = $props();

	const winner = $derived(tournament.podium[0]);
</script>

<a
	href={localHref(`/tournaments/${tournament.slug}`)}
	class="group flex min-w-0 flex-col overflow-hidden rounded-xl border border-[#3C3C3C] transition-colors hover:border-pink-400/60"
>
	<span
		class="relative block min-h-17 overflow-hidden grow p-2.5 tablet-sm:min-h-25 tablet-sm:p-3.5"
	>
		<TournamentArt bannerUrl={tournament.bannerUrl} accentColor={tournament.accentColor} small />
		<span
			class="art-shade block text-[13px] leading-snug font-bold text-white tablet-sm:text-[15px]"
		>
			{tournament.name}
		</span>
	</span>
	<span
		class="flex min-h-8 items-center gap-1.5 bg-[#E5E5E5] px-2.5 py-1.5 text-xs leading-tight font-semibold text-black group-hover:bg-[#D2D2D2] tablet-sm:px-3.5 tablet-sm:text-[13px]"
	>
		<span class="shrink-0 font-bold text-[#7A5200]">{formatPlacement(winner.placement)}</span>
		<Flags
			players={winner.players}
			countryCode={winner.countryCode}
			country={winner.country}
			format={tournament.format}
		/>
		<span class="min-w-0 wrap-anywhere">
			{winner.teamName || winner.players.map((p) => p.username).join(', ')}
		</span>
	</span>
</a>
