<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import PlayRow from '#lib/components/users/recent-plays/PlayRow.svelte';
	import type { ApiPlay, Play, ScraperPlay } from '#lib/models/play.ts';
	import ShowMoreButton from '#lib/components/ui/ShowMoreButton.svelte';
	import type { BeatmapExtended } from '#lib/models/osuApi/beatmap.ts';
	import { SvelteMap } from 'svelte/reactivity';
	import { beatmapKey, loadBeatmaps } from '#lib/utils/loadBeatmaps.ts';
	import { untrack } from 'svelte';

	let {
		recentPlays,
		itemsToShow = $bindable(5),
		openModal,
		showPp = true,
		beatmaps = new SvelteMap<string, BeatmapExtended | null>()
	}: {
		recentPlays: ApiPlay[] | ScraperPlay[];
		itemsToShow: number;
		/** False where the plays' pp cannot be trusted. */
		showPp?: boolean;
		openModal: (beatmap: BeatmapExtended | null | undefined, play?: Play | null) => void;
		beatmaps?: Map<string, BeatmapExtended | null>;
	} = $props();

	const monthFormat = new Intl.DateTimeFormat(getLocale(), { month: 'long', year: 'numeric' });

	function monthOf(play: Play): string {
		const date = play.PlayedDate ? new Date(play.PlayedDate) : null;
		return date && !Number.isNaN(date.getTime()) ? monthFormat.format(date) : m.unknown_date();
	}

	/** Neighbouring plays of the same month, in the order the plays came. */
	const months = $derived.by(() => {
		const groups: { month: string; plays: Play[] }[] = [];
		for (const play of recentPlays.slice(0, itemsToShow)) {
			const month = monthOf(play);
			const last = groups.at(-1);
			if (last?.month === month) last.plays.push(play);
			else groups.push({ month, plays: [play] });
		}
		return groups;
	});

	// The artwork of the rows on screen; only once this list is opened
	$effect(() => {
		const shown = recentPlays.slice(0, itemsToShow);
		untrack(() => loadBeatmaps(shown, beatmaps));
	});

	async function open(play: Play) {
		const key = play.Hash ?? play.Filename;
		const cached = beatmaps.get(key);
		openModal(cached, play);
		if (cached !== undefined) return;

		const response = await fetch('/api/beatmaps', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ lookups: [{ filename: play.Filename, hash: play.Hash }] })
		});
		if (!response.ok) return;

		const data = await response.json();
		const beatmap: BeatmapExtended | null = data.length > 0 ? data[0].beatmap : null;
		beatmaps.set(key, beatmap);
		openModal(beatmap, play);
	}
</script>

<h2 class="sr-only">{m.recent_plays()}</h2>
<div class="@container/list flex flex-col gap-2">
	{#each months as group, g (g)}
		<h3
			class="pt-1 text-xs font-semibold text-gray-400 first-letter:uppercase desktop-sm:uppercase"
		>
			{group.month}
		</h3>
		{#each group.plays as play, i (i)}
			<PlayRow {play} {showPp} beatmap={beatmaps.get(beatmapKey(play))} onopen={() => open(play)} />
		{/each}
	{/each}

	<ShowMoreButton bind:itemsToShow steps={[5, 25, 50]} totalItems={recentPlays.length} />
</div>
