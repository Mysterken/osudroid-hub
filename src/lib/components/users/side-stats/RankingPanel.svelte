<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import leaderboardRoundedIcon from '#lib/assets/icons/leaderboard-rounded.svg';
	import ContentCard from '#lib/components/layouts/ContentCard.svelte';

	let {
		source,
		globalRanking,
		countryRanking,
		scoreRanking,
		ppRanking
	}: {
		source: 'api' | 'scraper' | 'merged';
		globalRanking?: number;
		countryRanking?: number;
		scoreRanking?: number;
		ppRanking?: number;
	} = $props();
</script>

{#snippet userRanking(title = '', value = 0)}
	<tr>
		<td class="pb-1 text-left">{title}</td>
		<td class="pb-1 text-right font-bold">
			{isNaN(Number(value)) ? m.not_available() : `#${value ?? 0}`}
		</td>
	</tr>
{/snippet}

<ContentCard sx="!p-2.5 flex flex-col gap-2.5">
	<div class="flex items-center gap-3.5">
		<img class="size-8 filter invert" src={leaderboardRoundedIcon} alt={m.ranking_icon_alt()} />
		<h1 class="font-bold text-lg">{m.ranking()}</h1>
	</div>

	<div class="user-ranking flex flex-col justify-center w-full px-2">
		<table class="w-full text-sm max-w-100">
			<tbody>
				{#if source === 'api' || source === 'merged'}
					{@render userRanking(m.global_ranking(), globalRanking)}
					{@render userRanking(m.country_ranking(), countryRanking)}
				{:else if source === 'scraper'}
					{@render userRanking(m.score_ranking(), scoreRanking)}
					{@render userRanking(m.pp_ranking(), ppRanking)}
				{:else}
					{@render userRanking(m.no_ranking_data())}
				{/if}
			</tbody>
		</table>
	</div>
</ContentCard>
