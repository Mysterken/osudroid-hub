<script lang="ts">
	import Flags from '#lib/components/tournaments/Flags.svelte';
	import TournamentArt from '#lib/components/tournaments/TournamentArt.svelte';
	import TournamentTags from '#lib/components/tournaments/TournamentTags.svelte';
	import ExternalLink from '#lib/components/ui/ExternalLink.svelte';
	import type { TournamentStanding, TournamentSummary } from '#lib/models/tournament.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { formatDateRange } from '#lib/utils/format.ts';
	import { localHref } from '#lib/utils/localHref.ts';
	import { formatPlacement } from '#lib/utils/tournamentLabels.ts';
	import { AwardIcon, ChevronRightIcon, ExternalLinkIcon } from '@lucide/svelte';

	let {
		tournament,
		wide = false,
		hits = []
	}: {
		tournament: TournamentSummary;
		/** Across the page from a tablet up, for the event being played. */
		wide?: boolean;
		/** What the search found in it, with a link straight to each. */
		hits?: { label: string; name: string; suffix: string }[];
	} = $props();

	const href = $derived(localHref(`/tournaments/${tournament.slug}`));
	const facts = $derived(
		[
			formatDateRange(tournament.startDate, tournament.endDate),
			tournament.participantCount && m.tournament_players({ count: tournament.participantCount }),
			tournament.mappoolCount && m.maps_count({ count: tournament.mappoolCount }),
			tournament.matchCount && m.tournament_matches({ count: tournament.matchCount }),
			tournament.hasQualifiers && m.qualifiers(),
			tournament.staffCount && m.staff_count({ count: tournament.staffCount })
		].filter(Boolean)
	);
	const winner = $derived(tournament.podium[0]);
	const others = $derived(tournament.podium.slice(1));
	const names = (entry: TournamentStanding) => entry.players.map((p) => p.username).join(', ');
</script>

<article
	class="flex min-w-0 flex-col overflow-hidden rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] transition-colors hover:border-pink-400/60"
>
	<a {href} class="group flex grow flex-col -outline-offset-2">
		<span
			class="relative flex min-h-19 overflow-hidden grow flex-col-reverse justify-between gap-2 p-2.5 tablet-sm:gap-3 tablet-sm:p-3.5 {wide
				? 'tablet-sm:min-h-50 desktop-sm:min-h-55'
				: 'tablet-sm:min-h-40'}"
		>
			<TournamentArt
				bannerUrl={tournament.bannerUrl}
				accentColor={tournament.accentColor}
				small={!wide}
				eager={wide}
			/>
			<span class="art-shade min-w-0">
				<span
					class="block leading-tight font-bold wrap-anywhere text-white {wide
						? 'text-[17px] tablet-sm:text-xl'
						: 'text-[17px]'}"
				>
					{tournament.name}
				</span>
				<span class="mt-0.5 flex flex-wrap gap-x-1.5 text-xs text-gray-200 tablet-sm:text-[13px]">
					{#each facts as fact, i (i)}
						<span class="whitespace-nowrap">{i < facts.length - 1 ? `${fact} ·` : fact}</span>
					{/each}
				</span>
			</span>
			<span class="relative tablet-sm:self-end">
				<TournamentTags
					shortName={tournament.shortName}
					format={tournament.format}
					status={tournament.status === 'completed' ? undefined : tournament.status}
				/>
			</span>
		</span>
		<span
			class="flex min-h-9 items-center gap-2 bg-[#E5E5E5] px-3 py-1.5 text-[13px] leading-tight font-semibold text-black group-hover:bg-[#D2D2D2] tablet-sm:px-3.5"
		>
			{#if winner}
				<AwardIcon size={17} class="shrink-0 text-[#7A5200]" aria-hidden="true" />
				<span class="shrink-0">{formatPlacement(winner.placement)}</span>
				<Flags
					players={winner.players}
					countryCode={winner.countryCode}
					country={winner.country}
					format={tournament.format}
				/>
				<span class="flex min-w-0 flex-wrap items-baseline gap-x-2 wrap-anywhere">
					{winner.teamName || names(winner)}
					{#if winner.teamName}
						<span class="text-xs font-medium text-[#404040]">{names(winner)}</span>
					{/if}
				</span>
			{:else if tournament.round}
				{m.home_round_under_way({ round: tournament.round })}
			{:else if tournament.status === 'upcoming' && tournament.participantCount}
				{m.archive_registered({ count: tournament.participantCount })}
			{:else if tournament.status === 'completed'}
				{tournament.links.sheet ? m.archive_no_podium() : m.archive_no_podium_unknown()}
			{:else}
				{m.home_see_tournament()}
			{/if}
			<ChevronRightIcon size={18} class="ml-auto shrink-0" aria-hidden="true" />
		</span>
	</a>

	{#if hits.length}
		<ul class="flex flex-wrap gap-1.5 px-3 pt-2 tablet-sm:px-3.5">
			{#each hits as hit (hit.label + hit.name)}
				<li class="min-w-0">
					<a
						href="{href}{hit.suffix}"
						class="block rounded-md border border-pink-400/40 bg-pink-500/15 px-2 py-0.5 text-xs wrap-anywhere text-pink-100 hover:bg-pink-500/25"
					>
						<span class="font-bold text-pink-300">{hit.label}</span>
						{hit.name}
					</a>
				</li>
			{/each}
		</ul>
	{/if}

	{#if others.length || tournament.links.sheet}
		<div class="flex items-end gap-3 px-3 py-2 text-xs text-gray-300 tablet-sm:px-3.5">
			{#if others.length}
				<ul class="flex min-w-0 grow flex-col gap-1">
					{#each others as entry, i (i)}
						<li class="flex items-center gap-1.5">
							<span
								class="w-6 shrink-0 font-bold {entry.placementRank === 2
									? 'text-gray-100'
									: 'text-orange-400'}"
							>
								{formatPlacement(entry.placement)}
							</span>
							<Flags
								players={entry.players}
								countryCode={entry.countryCode}
								country={entry.country}
								format={tournament.format}
							/>
							<span class="min-w-0 wrap-anywhere">
								{entry.teamName || names(entry)}
								{#if entry.teamName}<span class="text-gray-400">{names(entry)}</span>{/if}
							</span>
						</li>
					{/each}
				</ul>
			{/if}
			{#if tournament.links.sheet}
				<ExternalLink
					href={tournament.links.sheet}
					class="ml-auto flex shrink-0 items-center gap-1 font-semibold text-gray-300 hover:text-white hover:underline"
				>
					{m.archive_sheet()}
					<ExternalLinkIcon size={12} aria-hidden="true" />
				</ExternalLink>
			{/if}
		</div>
	{/if}
</article>
