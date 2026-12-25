<script lang="ts">
	import { AwardIcon, CheckIcon, LockIcon } from '@lucide/svelte';
	import type { MedalView } from '#lib/models/medal.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { formatDate, formatNumber } from '#lib/utils/format.ts';

	let { medal, showState = false }: { medal: MedalView; showState?: boolean } = $props();

	/**
	 * Where a hinted medal shows its hint: a secret one always, a normal one until it is earned. The
	 * condition, when the server sent it, then waits behind a disclosure.
	 */
	const hint = $derived(medal.secret || !medal.earned ? medal.hint : null);

	const dateLine = $derived(
		medal.achievedAt
			? (medal.milestone ? m.medals_reached_by : m.medals_earned_by)({
					date: formatDate(medal.achievedAt * 1000)
				})
			: medal.firstSeenAt
				? m.medals_first_seen({ date: formatDate(medal.firstSeenAt * 1000) })
				: null
	);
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
		<h3 class="text-sm font-bold break-words text-white">{medal.name ?? m.medals_secret()}</h3>
		{#if hint}
			<p class="text-xs text-gray-300 italic">{hint}</p>
			{#if medal.description}
				<details class="text-xs">
					<summary class="cursor-pointer py-1 font-semibold text-pink-400 hover:text-pink-300">
						{m.medals_reveal()}<span class="sr-only">: {medal.name}</span>
					</summary>
					<p class="text-gray-300">{medal.description}</p>
				</details>
			{/if}
		{:else}
			<p class="text-xs text-gray-300">{medal.description ?? m.medals_secret_description()}</p>
		{/if}
		{#if medal.progress && !medal.earned}
			{@const { current, target } = medal.progress}
			<p class="mt-1 text-[11px] font-semibold text-gray-300 tabular-nums">
				<span class="sr-only">{m.medals_progress_label()}: </span>
				{formatNumber(current)} / {formatNumber(target)}
			</p>
			<div class="h-1 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
				<div class="h-full bg-pink-400/70" style="width:{(current / target) * 100}%"></div>
			</div>
		{/if}
		{#if showState}
			<p
				class="mt-1 flex items-center gap-1 text-[11px] font-semibold {medal.earned
					? 'text-pink-300'
					: 'text-gray-400'}"
			>
				{#if medal.earned}
					<CheckIcon size={12} aria-hidden="true" />
					{dateLine ?? m.medals_earned()}
				{:else}
					<LockIcon size={12} aria-hidden="true" />
					{m.medals_locked()}
				{/if}
			</p>
		{/if}
	</div>
</article>
