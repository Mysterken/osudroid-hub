<script lang="ts">
	import MedalText from '#lib/components/users/medals/MedalText.svelte';
	import type { MedalPageView, MedalView } from '#lib/models/medal.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { AwardIcon, ChevronDownIcon } from '@lucide/svelte';

	let {
		category,
		view,
		showState,
		selected,
		onselect
	}: {
		category: MedalPageView['categories'][number];
		view: 'icons' | 'list';
		/** With a player: what they have and lack. */
		showState: boolean;
		/** The id of the medal whose text is shown under the icons. */
		selected?: string;
		onselect: (id: string) => void;
	} = $props();

	const locked = $derived(category.medals.filter((medal) => medal.name === null));
	/** Locked secrets without a hint all look alike, so one stands for them. */
	const medals = $derived<MedalView[]>([
		...category.medals.filter((medal) => medal.name !== null),
		...(locked.length
			? [{ ...locked[0], description: m.medals_secret_count({ count: locked.length }) }]
			: [])
	]);
	const earned = $derived(category.medals.filter((medal) => medal.earned).length);
	const count = $derived(
		showState ? `${earned}/${category.medals.length}` : String(category.medals.length)
	);
	const isSecret = $derived(category.medals.every((medal) => medal.secret && !medal.earned));
	const shown = $derived(medals.find((medal) => medal.id === selected));
	const isDimmed = (medal: MedalView) => showState && !medal.earned;
	const nameOf = (medal: MedalView) =>
		(medal.name ?? m.medals_secret()) + (isDimmed(medal) ? ` (${m.medals_locked()})` : '');
</script>

{#snippet title()}
	<span class="min-w-0 grow">
		<h2 class="text-[15px] font-semibold text-white tablet-sm:text-base">{category.name}</h2>
		{#if isSecret}
			<span class="block text-[13px] text-gray-400">{m.medals_secret_note()}</span>
		{/if}
	</span>
	<span class="shrink-0 text-[13px] text-gray-400">{count}</span>
{/snippet}

{#snippet icon(medal: MedalView, classes: string)}
	{#if medal.iconUrl}
		<img
			src={medal.iconUrl}
			alt=""
			class="{classes} {isDimmed(medal) ? 'opacity-40 grayscale' : ''}"
			width="56"
			height="56"
			loading="lazy"
		/>
	{:else if medal.name === null}
		<span
			class="{classes} grid place-items-center rounded-full border border-dashed border-gray-500 text-gray-300"
			aria-hidden="true"
		>
			?
		</span>
	{:else}
		<AwardIcon class="{classes} p-2 {isDimmed(medal) ? 'text-gray-500' : 'text-pink-400'}" />
	{/if}
{/snippet}

{#if view === 'icons'}
	<section
		class="flex flex-col overflow-hidden rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] {category
			.medals.length > 20
			? 'desktop-sm:col-span-2'
			: ''}"
	>
		<div class="flex items-start gap-3 px-3.5 pt-3 tablet-sm:px-5 tablet-sm:pt-4">
			{@render title()}
		</div>
		<ul
			class="grid grid-cols-6 gap-x-1 gap-y-2 px-2.5 pt-2 pb-3 tablet-sm:grid-cols-[repeat(auto-fill,minmax(70px,1fr))] tablet-sm:gap-y-2.5 tablet-sm:px-3 tablet-sm:pt-3 tablet-sm:pb-4"
		>
			{#each medals as medal (medal.id)}
				<li class="flex justify-center">
					<button
						type="button"
						aria-label={nameOf(medal)}
						title={medal.name ?? m.medals_secret()}
						aria-pressed={selected === medal.id}
						onclick={() => onselect(medal.id)}
						class="grid size-12 cursor-pointer place-items-center rounded-xl hover:bg-white/10 tablet-sm:size-16 {selected ===
						medal.id
							? 'bg-white/10 ring-2 ring-white'
							: ''}"
					>
						{@render icon(medal, 'size-10 tablet-sm:size-13')}
					</button>
				</li>
			{/each}
		</ul>
		<div aria-live="polite" class="mt-auto">
			{#if shown}
				<!-- A name and one line of text fit side by side on a wide screen -->
				<article
					class="bg-[#E5E5E5] px-3.5 py-2.5 tablet-sm:px-5 {showState || shown.hint
						? ''
						: 'tablet-sm:flex tablet-sm:items-baseline tablet-sm:justify-between tablet-sm:gap-4'}"
				>
					<MedalText medal={shown} {showState} light />
				</article>
			{/if}
		</div>
	</section>
{:else}
	<details open class="group overflow-hidden rounded-xl border border-[#3C3C3C] bg-[#2A2A2A]">
		<summary
			class="flex min-h-12 cursor-pointer list-none items-center gap-3 px-3.5 py-2 tablet-sm:px-5 [&::-webkit-details-marker]:hidden"
		>
			{@render title()}
			<ChevronDownIcon
				size={16}
				class="shrink-0 text-gray-300 group-open:rotate-180"
				aria-hidden="true"
			/>
		</summary>
		<!-- One pixel between the cells lets the darker background through as lines -->
		<ul
			class="grid gap-px border-t border-[#3C3C3C] bg-[#3C3C3C] tablet-sm:grid-cols-2 desktop-sm:grid-cols-3"
		>
			{#each medals as medal (medal.id)}
				<li class="bg-[#2A2A2A]">
					<article class="flex items-center gap-3 px-3.5 py-2.5 tablet-sm:px-5">
						{@render icon(medal, 'size-11 shrink-0')}
						<div class="min-w-0 grow"><MedalText {medal} {showState} /></div>
					</article>
				</li>
			{/each}
			<!-- Fills the last row, whose lines would otherwise show as a block -->
			{#if medals.length % 2}<li
					class="hidden bg-[#2A2A2A] tablet-sm:block desktop-sm:hidden"
					aria-hidden="true"
				></li>{/if}
			{#if medals.length % 3}<li
					class="hidden bg-[#2A2A2A] desktop-sm:block {medals.length % 3 === 1 ? 'col-span-2' : ''}"
					aria-hidden="true"
				></li>{/if}
		</ul>
	</details>
{/if}
