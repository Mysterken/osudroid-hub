<script lang="ts">
	import type { MedalPageView } from '#lib/models/medal.ts';
	import ContentCard from '#lib/components/layouts/ContentCard.svelte';
	import MedalCard from '#lib/components/users/medals/MedalCard.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { localHref } from '#lib/utils/localHref.ts';

	const LATEST_SHOWN = 6;

	let { uid }: { uid: number } = $props();
	let view = $state<MedalPageView | null>(null);

	const latest = $derived(
		(view?.categories.flatMap((c) => c.medals) ?? [])
			.filter((medal) => medal.earned)
			.sort((a, b) => (b.achievedAt ?? b.firstSeenAt ?? 0) - (a.achievedAt ?? a.firstSeenAt ?? 0))
			.slice(0, LATEST_SHOWN)
	);

	$effect(() => {
		const controller = new AbortController();
		view = null;
		fetch(`/api/users/${uid}/medals?locale=${getLocale()}`, { signal: controller.signal })
			.then((r) => (r.ok ? r.json() : null))
			.then((data: MedalPageView | null) => (view = data))
			.catch(() => {});
		return () => controller.abort();
	});
</script>

{#if view?.enabled}
	<ContentCard>
		<div class="flex flex-wrap items-baseline justify-between gap-2 text-left">
			<h2 class="text-lg font-bold text-white">{m.medals()}</h2>
			<p class="text-sm text-gray-300">
				{m.medals_progress({ earned: view.earnedCount, total: view.total })}
			</p>
		</div>
		{#if latest.length}
			<ul class="mt-3 grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2">
				{#each latest as medal (medal.id)}
					<li><MedalCard {medal} /></li>
				{/each}
			</ul>
		{:else}
			<p class="mt-3 text-sm text-gray-400">{m.medals_none_yet()}</p>
		{/if}
		<a
			href={localHref(`/medals?uid=${uid}`)}
			class="mt-3 inline-block text-sm font-semibold text-pink-400 hover:text-pink-300"
		>
			{m.medals_view_all()}
		</a>
	</ContentCard>
{/if}
