<script lang="ts">
	import type { MedalView } from '#lib/models/medal.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { formatDate, formatNumber } from '#lib/utils/format.ts';
	import { CheckIcon, LockIcon } from '@lucide/svelte';

	let {
		medal,
		showState = false,
		light = false
	}: {
		medal: MedalView;
		/** With a player: whether they earned it, since when or how far they are. */
		showState?: boolean;
		/** On a light strip instead of a dark card. */
		light?: boolean;
	} = $props();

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
	const text = $derived(light ? 'text-gray-800' : 'text-gray-300');
	const link = $derived(
		light ? 'text-pink-800 hover:text-pink-950' : 'text-pink-400 hover:text-pink-300'
	);
</script>

<h3 class="text-sm font-bold wrap-anywhere {light ? 'text-black' : 'text-white'}">
	{medal.name ?? m.medals_secret()}
</h3>
{#if hint}
	<p class="text-[13px] leading-snug italic {text}">{hint}</p>
	{#if medal.description}
		<details class="text-xs">
			<summary class="cursor-pointer py-1 font-semibold {link}">
				{m.medals_reveal()}<span class="sr-only">: {medal.name}</span>
			</summary>
			<p class={text}>{medal.description}</p>
		</details>
	{/if}
{:else}
	<p class="text-[13px] leading-snug {text}">
		{medal.description ?? m.medals_secret_description()}
	</p>
{/if}
{#if medal.progress && !medal.earned}
	{const { current, target } = $derived(medal.progress)}
	<p class="mt-1 text-[11px] font-semibold tabular-nums {text}">
		<span class="sr-only">{m.medals_progress_label()}: </span>
		{formatNumber(current)} / {formatNumber(target)}
	</p>
	<div
		class="h-1 overflow-hidden rounded-full {light ? 'bg-black/15' : 'bg-white/10'}"
		aria-hidden="true"
	>
		<div
			class="h-full {light ? 'bg-pink-700' : 'bg-pink-400/70'}"
			style="width:{(current / target) * 100}%"
		></div>
	</div>
{/if}
{#if showState}
	<p
		class="mt-1 flex items-center gap-1 text-[11px] font-semibold {!medal.earned
			? light
				? 'text-gray-700'
				: 'text-gray-400'
			: light
				? 'text-pink-800'
				: 'text-pink-300'}"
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
