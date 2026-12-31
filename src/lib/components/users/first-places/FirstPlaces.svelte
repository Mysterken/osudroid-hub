<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { SearchIcon, SquareIcon, LoaderCircleIcon, CrownIcon } from '@lucide/svelte';
	import { Switch } from '@skeletonlabs/skeleton-svelte';
	import PlayRow from '#lib/components/users/recent-plays/PlayRow.svelte';
	import type { PlayerAnalyticsScanner } from '#lib/stores/analyticsScanner.svelte.ts';
	import type { BeatmapExtended } from '#lib/models/osuApi/beatmap.ts';
	import { SvelteMap } from 'svelte/reactivity';
	import { beatmapKey, loadBeatmaps } from '#lib/utils/loadBeatmaps.ts';
	import { untrack } from 'svelte';
	import type { ApiPlay } from '#lib/models/play.ts';

	let {
		scanner,
		openModal,
		beatmaps = new SvelteMap<string, BeatmapExtended | null>()
	}: {
		scanner: PlayerAnalyticsScanner;
		openModal: (beatmap: BeatmapExtended | null | undefined, play?: ApiPlay | null) => void;
		beatmaps?: Map<string, BeatmapExtended | null>;
	} = $props();

	let showUnranked = $state(false);
	let sortBy = $state<'date-asc' | 'date-desc' | 'pp'>('date-desc');

	// Derived state for filtering and sorting First Places
	let filteredFirstPlaces = $derived(
		scanner.stats.firstPlaces.filter((fp) => showUnranked || (fp.MapPP && fp.MapPP > 0))
	);

	let sortedFirstPlaces = $derived(
		[...filteredFirstPlaces].sort((a, b) => {
			if (sortBy === 'pp') return (b.MapPP || 0) - (a.MapPP || 0);

			// Fallback to 0 if PlayedDate is missing to prevent sorting crashes
			const dateA = a.PlayedDate ? new Date(a.PlayedDate).getTime() : 0;
			const dateB = b.PlayedDate ? new Date(b.PlayedDate).getTime() : 0;

			if (sortBy === 'date-desc') return dateB - dateA;
			return dateA - dateB;
		})
	);

	let isScanning = $derived(
		['scraping_profile', 'scanning_firsts', 'rate_limited'].includes(scanner.status)
	);

	// How many rows are shown; more on request
	let shown = $state(10);

	// The artwork of the rows on screen; only once this list is opened
	$effect(() => {
		const rows = sortedFirstPlaces.slice(0, shown);
		untrack(() => loadBeatmaps(rows, beatmaps));
	});

	async function loadBeatmapModal(fp: ApiPlay) {
		const cacheKey = fp.Hash ?? fp.Filename;

		if (beatmaps && beatmaps.has(cacheKey)) {
			const cachedBeatmap = beatmaps.get(cacheKey) ?? null;
			openModal(cachedBeatmap, fp);
			return;
		}

		openModal(null, fp);

		try {
			const response = await fetch('/api/beatmaps', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ lookups: [{ hash: fp.Hash, filename: fp.Filename }] })
			});

			if (response.ok) {
				const data = await response.json();

				const fetchedBeatmap: BeatmapExtended | null = data.length > 0 ? data[0].beatmap : null;
				beatmaps?.set(cacheKey, fetchedBeatmap);
				openModal(fetchedBeatmap, fp);
			}
		} catch (err) {
			console.error('Failed to load beatmap modal', err);
		}
	}
</script>

<h2 class="sr-only">{m.firsts_title()}</h2>
<div class="@container/list flex flex-col gap-2">
	{#if scanner.stats.firstPlaces.length > 0}
		<div class="flex flex-wrap items-center justify-between gap-3 tablet-sm:justify-end">
			<select
				bind:value={sortBy}
				aria-label={m.firsts_sort_label()}
				class="select w-auto cursor-pointer rounded-lg border border-[#3C3C3C] bg-[#2A2A2A] py-2 pr-9 pl-3 text-sm text-gray-100"
			>
				<option value="date-desc">{m.firsts_sort_latest()}</option>
				<option value="date-asc">{m.firsts_sort_earliest()}</option>
				<option value="pp">{m.firsts_sort_pp()}</option>
			</select>

			<Switch
				checked={showUnranked}
				onCheckedChange={(e) => (showUnranked = e.checked)}
				name="unranked-toggle"
				class="flex cursor-pointer items-center gap-2"
			>
				<Switch.Label class="cursor-pointer text-sm text-gray-200">
					{m.firsts_include_unranked()}
				</Switch.Label>
				<Switch.Control><Switch.Thumb /></Switch.Control>
				<Switch.HiddenInput />
			</Switch>
		</div>
	{/if}

	{#if isScanning}
		<div
			class="flex items-center justify-between rounded-lg border border-[#3C3C3C] bg-[#2A2A2A] p-3"
		>
			<div class="flex items-center gap-3">
				<LoaderCircleIcon size={18} class="animate-spin text-pink-500" />
				<span class="text-sm font-medium text-gray-300">
					{#if scanner.hashesTotal > 0}
						{m.firsts_verifying()}
						<span class="font-bold text-white">{scanner.hashesChecked}</span>
						/ {scanner.hashesTotal}
					{:else}
						{m.firsts_fetching()}
					{/if}
				</span>
			</div>
			<button
				type="button"
				class="btn preset-filled-error-500 flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold"
				onclick={() => scanner.stop()}
				aria-label={m.stop()}
			>
				<SquareIcon size={14} class="shrink-0 fill-current" />
				<span class="hidden phone-sm:inline">{m.stop()}</span>
			</button>
		</div>
	{/if}

	{#if scanner.stats.firstPlaces.length > 0}
		{#if sortedFirstPlaces.length === 0}
			<div
				class="rounded-lg border border-[#3C3C3C] bg-[#2A2A2A] py-12 text-center text-sm text-gray-400"
			>
				{m.firsts_no_match()}
				{#if !showUnranked}
					<span class="mt-1 block text-xs">{m.firsts_no_match_hint()}</span>
				{/if}
			</div>
		{:else}
			{#each sortedFirstPlaces.slice(0, shown) as fp (fp.Hash || fp.Filename)}
				<PlayRow
					play={fp}
					beatmap={beatmaps.get(beatmapKey(fp))}
					variant="firsts"
					onopen={() => loadBeatmapModal(fp)}
				/>
			{/each}
			{#if sortedFirstPlaces.length > shown}
				<button
					type="button"
					class="mt-1 w-full cursor-pointer rounded-lg border border-[#3C3C3C] bg-[#2A2A2A] py-3 text-sm font-bold text-gray-100 transition-colors hover:border-pink-400/60 hover:text-white"
					onclick={() => (shown += 40)}
				>
					{m.show_more()}
				</button>
			{/if}
		{/if}
	{:else if isScanning}
		<div
			class="flex flex-col items-center justify-center gap-3 rounded-lg border border-[#3C3C3C] bg-[#2A2A2A] py-12 text-center text-sm text-gray-400"
		>
			<SearchIcon size={28} class="animate-pulse text-gray-500" />
			{m.firsts_searching()}
		</div>
	{:else if scanner.mode === 'deep' && scanner.status === 'done'}
		<div
			class="rounded-lg border border-[#3C3C3C] bg-[#2A2A2A] py-12 text-center text-sm text-gray-400"
		>
			{m.firsts_none()}
		</div>
	{:else}
		<div
			class="flex flex-col items-center gap-4 rounded-lg border border-[#3C3C3C] bg-[#2A2A2A] px-4 py-10 text-center"
		>
			<CrownIcon size={36} class="mb-1 text-gray-500" />
			<div class="space-y-1">
				<p class="text-sm font-bold text-white">{m.firsts_required()}</p>
				<p class="mx-auto max-w-sm text-xs text-gray-400">{m.firsts_required_hint()}</p>
			</div>
			<button
				type="button"
				class="btn preset-filled-primary-500 flex items-center rounded-lg px-5 py-2 text-sm font-bold"
				onclick={() => scanner.start(false, 'deep')}
			>
				<SearchIcon size={16} class="mr-2 inline" />
				{m.firsts_run()}
			</button>
		</div>
	{/if}
</div>
