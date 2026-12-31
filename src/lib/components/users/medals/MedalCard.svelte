<script lang="ts">
	import { AwardIcon } from '@lucide/svelte';
	import type { MedalView } from '#lib/models/medal.ts';
	import MedalText from '#lib/components/users/medals/MedalText.svelte';

	let { medal, showState = false }: { medal: MedalView; showState?: boolean } = $props();
</script>

<article
	class="flex h-full gap-3 rounded-[10px] border p-3 text-left {showState && !medal.earned
		? 'border-dashed border-white/15 bg-transparent'
		: 'border-pink-400/40 bg-white/[0.04]'}"
>
	<div class="flex size-12 shrink-0 items-center justify-center">
		{#if medal.iconUrl}
			<img
				src={medal.iconUrl}
				alt=""
				class="size-12 {showState && !medal.earned ? 'opacity-40 grayscale' : ''}"
				width="48"
				height="48"
				loading="lazy"
			/>
		{:else}
			<AwardIcon size={32} class={medal.earned ? 'text-pink-400' : 'text-gray-500'} />
		{/if}
	</div>
	<div class="min-w-0 flex-1">
		<MedalText {medal} {showState} />
	</div>
</article>
