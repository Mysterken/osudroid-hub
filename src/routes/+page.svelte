<script lang="ts">
	import FeaturedTournament from '#lib/components/home/FeaturedTournament.svelte';
	import FinalStandings from '#lib/components/home/FinalStandings.svelte';
	import NextMatches from '#lib/components/home/NextMatches.svelte';
	import ResultCard from '#lib/components/home/ResultCard.svelte';
	import TopPlayers from '#lib/components/home/TopPlayers.svelte';
	import ContentLayout from '#lib/components/layouts/ContentLayout.svelte';
	import Seo from '#lib/components/layouts/Seo.svelte';
	import SectionTitle from '#lib/components/ui/SectionTitle.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { localHref } from '#lib/utils/localHref.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const tournaments = $derived(data.tournaments);
	const latest = $derived(tournaments.isOngoing ? undefined : tournaments.featured[0]);
</script>

<Seo title="osu!droid Hub" description={m.home_description()} />

<ContentLayout>
	<div class="flex flex-col gap-6 tablet-sm:gap-8">
		<div>
			<h1 class="text-[26px] leading-tight font-bold text-white">osu!droid Hub</h1>
			<p class="mt-1 text-sm text-gray-400 tablet-sm:text-[15px]">{m.home_tagline()}</p>
		</div>

		<div
			class="grid gap-6 tablet-sm:gap-8 {tournaments.featured.length
				? 'desktop-sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] desktop-sm:gap-6'
				: ''}"
		>
			{#if tournaments.featured.length}
				<div class="flex min-w-0 flex-col gap-3 tablet-sm:gap-8 desktop-sm:gap-3">
					<section class="flex grow flex-col gap-3">
						<SectionTitle
							title={tournaments.isOngoing
								? m.home_ongoing({ count: tournaments.featured.length })
								: m.home_latest()}
						/>
						{#each tournaments.featured as tournament (tournament.slug)}
							<FeaturedTournament {tournament} />
						{/each}
					</section>
					{#if tournaments.nextMatches.length}
						<NextMatches matches={tournaments.nextMatches} />
					{:else if latest?.podium.length}
						<FinalStandings tournament={latest} />
					{/if}
				</div>
			{/if}

			<section class="flex min-w-0 flex-col gap-3">
				<SectionTitle
					title={m.home_top_players()}
					href={localHref('/leaderboard')}
					linkLabel={m.home_full_leaderboard()}
				/>
				<TopPlayers players={data.topPlayers} wide={!tournaments.featured.length} />
			</section>
		</div>

		{#if tournaments.results.length}
			<section class="flex flex-col gap-3">
				<SectionTitle
					title={tournaments.isOngoing ? m.home_latest_results() : m.home_earlier()}
					href={localHref('/tournaments')}
					linkLabel={m.all_tournaments()}
				/>
				<!-- Two on a phone, three wider -->
				<div
					class="grid grid-cols-2 gap-2.5 tablet-sm:grid-cols-3 tablet-sm:gap-3 desktop-sm:gap-6"
				>
					{#each tournaments.results as tournament (tournament.slug)}
						<div class="flex min-w-0 nth-[3]:max-tablet-sm:hidden *:grow">
							<ResultCard {tournament} />
						</div>
					{/each}
				</div>
			</section>
		{/if}
	</div>
</ContentLayout>
