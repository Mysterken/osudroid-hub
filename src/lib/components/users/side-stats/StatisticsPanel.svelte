<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { formatNumber, formatPercent } from '#lib/utils/format.ts';
	import { tooltip } from '#lib/actions/tooltip.ts';
	import ContentCard from '#lib/components/layouts/ContentCard.svelte';
	import { ChartPieIcon } from '@lucide/svelte';

	let {
		source,
		performancePoints,
		simulatedPerformancePoints = performancePoints,
		score,
		accuracy,
		playcount
	}: {
		source: 'api' | 'scraper' | 'merged';
		performancePoints: number;
		simulatedPerformancePoints?: number;
		score: number;
		accuracy: number;
		playcount: number;
	} = $props();

	let displayedPerformancePoints = $derived(
		performancePoints === 0 && simulatedPerformancePoints !== 0
			? simulatedPerformancePoints
			: performancePoints
	);
	let isSimulated = $derived(performancePoints === 0 && simulatedPerformancePoints !== 0);
	let formattedPerformancePoints = $derived(Math.round(displayedPerformancePoints));
	let calculatedAccuracy = $derived(
		formatPercent(source === 'api' || source === 'merged' ? accuracy * 100 : accuracy)
	);
	let formattedScore = $derived(formatNumber(score));
	let formattedPlaycount = $derived(formatNumber(playcount));

	let stats = $derived([
		{
			name: m.performance_points(),
			value: formattedPerformancePoints,
			id: 'pp',
			info: isSimulated ? m.simulated_pp() : performancePoints,
			isSimulated
		},
		{ name: m.score(), value: formattedScore, id: 'score' },
		{ name: m.hit_accuracy(), value: calculatedAccuracy, id: 'accuracy' },
		{ name: m.play_count(), value: formattedPlaycount, id: 'playcount' }
	]);
</script>

{#snippet userStats()}
	<div class="space-y-1">
		{#each stats as stat (stat.id)}
			<div class="flex justify-between items-center">
				<span class="text-left whitespace-nowrap">{stat.name}</span>
				<span
					class="text-right font-bold truncate"
					class:opacity-70={stat.isSimulated}
					use:tooltip={{ text: String(stat.info ?? '') }}
				>
					{stat.value}
				</span>
			</div>
		{/each}
	</div>
{/snippet}

<ContentCard sx="!p-2.5 flex flex-col gap-2.5">
	<div class="flex items-center gap-3.5">
		<ChartPieIcon class="size-8" />
		<h1 class="font-bold text-lg">{m.statistics()}</h1>
	</div>
	<div class="user-stats flex flex-col justify-center w-full px-2">
		{@render userStats()}
	</div>
</ContentCard>
