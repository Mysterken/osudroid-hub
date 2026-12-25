<script lang="ts">
	import type { MedalPageView } from '#lib/models/medal.ts';
	import ContentCard from '#lib/components/layouts/ContentCard.svelte';
	import MedalIcons from '#lib/components/users/medals/MedalIcons.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { localHref } from '#lib/utils/localHref.ts';

	let { uid }: { uid: number } = $props();
	let view = $state<MedalPageView | null>(null);
	let showLocked = $state(false);

	$effect(() => {
		const controller = new AbortController();
		view = null;
		showLocked = false;
		fetch(`/api/users/${uid}/medals?locale=${getLocale()}`, { signal: controller.signal })
			.then((r) => (r.ok ? r.json() : null))
			.then((data: MedalPageView | null) => (view = data))
			.catch(() => {});
		return () => controller.abort();
	});
</script>

{#if view?.enabled}
	<ContentCard sx="text-left">
		<div class="flex flex-wrap items-center gap-x-3 gap-y-2">
			<h2 class="text-lg font-bold text-white">{m.medals()}</h2>
			<p class="text-sm text-gray-300">
				{m.medals_progress({ earned: view.earnedCount, total: view.total })}
			</p>
			{#if view.earnedCount < view.total}
				<button
					type="button"
					class="ml-auto rounded-full border px-3 py-1 text-xs font-semibold {showLocked
						? 'border-pink-400 bg-pink-400/15 text-pink-200'
						: 'border-white/20 text-gray-300 hover:border-pink-400/60'}"
					aria-pressed={showLocked}
					onclick={() => (showLocked = !showLocked)}
				>
					{m.medals_show_locked()}
				</button>
			{/if}
		</div>
		{#if !view.earnedCount}
			<p class="mt-3 text-sm text-gray-400">{m.medals_none_yet()}</p>
		{/if}
		<MedalIcons categories={view.categories} {showLocked} />
		<a
			href={localHref(`/medals?uid=${uid}`)}
			class="mt-3 inline-block text-sm font-semibold text-pink-400 hover:text-pink-300"
		>
			{m.medals_view_all()}
		</a>
	</ContentCard>
{/if}
