<script lang="ts">
	import { ChevronRightIcon } from '@lucide/svelte';
	import type { MedalPageView } from '#lib/models/medal.ts';
	import MedalIcons from '#lib/components/users/medals/MedalIcons.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { localHref } from '#lib/utils/localHref.ts';

	let { uid, view }: { uid: number; view: MedalPageView } = $props();
	// Another player starts folded again
	let showLocked = $derived.by(() => {
		void uid;
		return false;
	});
</script>

<div class="text-left">
	<div class="flex flex-wrap items-center gap-x-3 gap-y-2">
		<h2 class="sr-only">{m.medals()}</h2>
		<p class="text-base font-bold text-white">
			{m.medals_progress({ earned: view.earnedCount, total: view.total })}
		</p>
		{#if view.earnedCount < view.total}
			<button
				type="button"
				class="ml-auto cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold {showLocked
					? 'border-pink-400 bg-pink-400/15 text-pink-200'
					: 'border-white/20 text-gray-200 hover:border-pink-400/60'}"
				aria-pressed={showLocked}
				onclick={() => (showLocked = !showLocked)}
			>
				{m.medals_show_locked()}
			</button>
		{/if}
	</div>
	<div class="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
		<div
			class="h-full rounded-full bg-pink-600"
			style="width: {view.total ? (view.earnedCount / view.total) * 100 : 0}%"
		></div>
	</div>
	{#if !view.earnedCount}
		<p class="mt-3 text-sm text-gray-400">{m.medals_none_yet()}</p>
	{/if}
	<MedalIcons categories={view.categories} {showLocked} />
	<div class="mt-4 text-center">
		<a
			href={localHref(`/medals?uid=${uid}`)}
			class="inline-flex items-center gap-1 text-sm font-semibold text-pink-400 hover:text-pink-300"
		>
			{m.medals_view_all()}
			<ChevronRightIcon size={16} aria-hidden="true" />
		</a>
	</div>
</div>
