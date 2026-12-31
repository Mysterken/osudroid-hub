<script lang="ts">
	import TournamentArt from '#lib/components/tournaments/TournamentArt.svelte';
	import type { BeatmapExtended, Beatmapset } from '#lib/models/osuApi/beatmap.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { getDifficultyColor } from '#lib/utils/colors.ts';
	import { playUtils } from '#lib/utils/playUtils.ts';
	import { ExternalLinkIcon, PlayIcon, SquareIcon } from '@lucide/svelte';

	let {
		beatmap,
		beatmapset,
		availableBeatmaps,
		numericBeatmapId,
		onDifficultyChange
	}: {
		beatmap: BeatmapExtended;
		beatmapset: Beatmapset;
		availableBeatmaps: BeatmapExtended[];
		numericBeatmapId: number | null;
		onDifficultyChange: (id: number) => void;
	} = $props();

	let hoveredBeatmap = $state<BeatmapExtended | null>(null);
	const shown = $derived(hoveredBeatmap ?? beatmap);

	const stats = $derived([
		{ label: m.length(), value: playUtils.formatLength(beatmap.total_length) },
		{ label: 'BPM', value: beatmap.bpm ?? m.not_available() },
		{ label: 'CS', value: beatmap.cs },
		{ label: 'AR', value: beatmap.ar },
		{ label: 'OD', value: beatmap.accuracy },
		{ label: 'HP', value: beatmap.drain }
	]);

	let audioEl = $state<HTMLAudioElement>();
	let isPlaying = $state(false);

	function togglePreview(): void {
		if (!audioEl) return;
		if (isPlaying) return stopPreview();
		audioEl.play();
		isPlaying = true;
	}

	export function stopPreview(): void {
		if (audioEl) {
			audioEl.pause();
			audioEl.currentTime = 0;
		}
		isPlaying = false;
	}

	const STATUS: Record<number, { label: () => string; color: string }> = {
		'-2': { label: m.status_graveyard, color: 'text-gray-300' },
		'-1': { label: m.status_wip, color: 'text-gray-300' },
		'0': { label: m.status_pending, color: 'text-yellow-400' },
		'1': { label: m.status_ranked, color: 'text-green-400' },
		'2': { label: m.status_approved, color: 'text-blue-400' },
		'3': { label: m.status_qualified, color: 'text-cyan-400' },
		'4': { label: m.status_loved, color: 'text-pink-400' }
	};
	const status = $derived(
		beatmap.ranked === undefined
			? undefined
			: (STATUS[beatmap.ranked] ?? { label: m.unknown, color: 'text-gray-300' })
	);
</script>

{#snippet dots(className: string)}
	<div class="flex flex-wrap gap-2 tablet-sm:gap-3 {className}">
		{#each availableBeatmaps as diff (diff.id)}
			<button
				type="button"
				onmouseenter={() => (hoveredBeatmap = diff)}
				onmouseleave={() => (hoveredBeatmap = null)}
				onfocus={() => (hoveredBeatmap = diff)}
				onblur={() => (hoveredBeatmap = null)}
				onclick={() => onDifficultyChange(diff.id)}
				aria-label={diff.version}
				aria-pressed={diff.id === numericBeatmapId}
				class="size-7 shrink-0 cursor-pointer rounded-full border border-white/35 outline-2 outline-offset-2 transition-transform hover:scale-110 tablet-sm:size-4.5 {diff.id ===
				numericBeatmapId
					? 'outline-white'
					: 'outline-transparent focus-visible:outline-pink-400'}"
				style="background-color: {getDifficultyColor(diff.difficulty_rating)};"
			></button>
		{/each}
	</div>
{/snippet}

{#if beatmapset.preview_url}
	<audio bind:this={audioEl} src={beatmapset.preview_url} onended={() => (isPlaying = false)}
	></audio>
{/if}

<div class="flex flex-col gap-3">
	<section class="overflow-hidden rounded-xl border border-[#3C3C3C] bg-[#2A2A2A]">
		<div
			class="relative flex min-h-32 flex-col justify-end gap-3 p-3 tablet-sm:min-h-55 tablet-sm:justify-between tablet-sm:px-6 tablet-sm:py-5"
		>
			<TournamentArt
				bannerUrl={beatmapset.covers?.['cover@2x'] ?? beatmapset.covers?.cover}
				eager
			/>
			{#if status}
				<!-- Before the title on phones, so a long one never runs under it -->
				<span
					class="relative mb-auto self-end rounded-full border border-current bg-black/55 px-2.5 py-0.5 text-xs font-semibold tablet-sm:absolute tablet-sm:top-4 tablet-sm:right-4 tablet-sm:rounded {status.color}"
				>
					{status.label()}
				</span>
			{/if}
			<div class="relative min-w-0 tablet-sm:pr-24">
				<h1
					class="text-2xl leading-tight font-bold text-balance wrap-anywhere text-white tablet-sm:text-[30px]"
				>
					{beatmapset.title ?? m.unknown_title()}
				</h1>
				<p class="text-[13px] wrap-anywhere text-gray-200 tablet-sm:mt-1 tablet-sm:text-base">
					{beatmapset.artist ?? ''}
				</p>
				<p class="mt-0.5 hidden text-sm text-gray-300 tablet-sm:block">
					{m.beatmap_by({ creator: beatmapset.creator ?? m.unknown() })}
				</p>
			</div>
			<div class="relative hidden items-center gap-4 tablet-sm:flex">
				{#if availableBeatmaps.length > 1}{@render dots('')}{/if}
				<p class="min-w-0 text-sm font-semibold wrap-anywhere text-yellow-400">
					[{shown.version}] {shown.difficulty_rating.toFixed(2)}★
				</p>
			</div>
		</div>

		<div class="flex flex-col gap-3 p-3 tablet-sm:hidden">
			<p class="flex items-baseline justify-between gap-3 text-sm">
				<span class="min-w-0 font-semibold wrap-anywhere text-yellow-400">
					[{shown.version}]
					<span class="whitespace-nowrap text-white">{shown.difficulty_rating.toFixed(2)}★</span>
				</span>
				<span class="max-w-1/2 shrink-0 text-right text-xs wrap-anywhere text-gray-400">
					{m.beatmap_by({ creator: beatmapset.creator ?? m.unknown() })}
				</span>
			</p>
			<dl class="flex justify-between gap-2">
				{#each stats as { label, value } (label)}
					<div>
						<dt class="text-[11px] text-gray-400">{label}</dt>
						<dd class="text-[13px] font-bold text-white">{value}</dd>
					</div>
				{/each}
			</dl>
		</div>

		<div
			class="flex min-h-9.5 items-stretch bg-[#E5E5E5] text-[13px] font-semibold text-black tablet-sm:px-3"
		>
			<dl class="hidden flex-wrap items-center gap-x-5 px-3 font-medium tablet-sm:flex">
				{#each stats as { label, value } (label)}
					<div class="flex gap-1">
						<dt>{label}</dt>
						<dd class="font-bold">{value}</dd>
					</div>
				{/each}
			</dl>
			<div class="flex flex-1 tablet-sm:justify-end">
				{#if beatmapset.preview_url}
					<button
						type="button"
						onclick={togglePreview}
						class="flex flex-1 cursor-pointer items-center justify-center gap-2 px-3 whitespace-nowrap hover:bg-[#D2D2D2] tablet-sm:flex-none"
					>
						{#if isPlaying}
							<SquareIcon size={15} /> {m.preview_stop()}
						{:else}
							<PlayIcon size={15} /> {m.preview_play()}
						{/if}
					</button>
				{/if}
				{#if beatmap.url}
					<a
						href={beatmap.url}
						target="_blank"
						rel="external noopener noreferrer"
						class="flex flex-1 items-center justify-center gap-2 px-3 whitespace-nowrap hover:bg-[#D2D2D2] tablet-sm:flex-none"
					>
						<ExternalLinkIcon size={15} />
						{m.view_on_osu()}
					</a>
				{/if}
			</div>
		</div>
	</section>

	{#if availableBeatmaps.length > 1}
		<div class="flex items-center justify-between gap-3 px-1 tablet-sm:hidden">
			{@render dots('')}
			<span class="shrink-0 text-[13px] text-gray-400">
				{m.beatmap_difficulties({ count: availableBeatmaps.length })}
			</span>
		</div>
	{/if}
</div>
