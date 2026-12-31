<script lang="ts">
	import { AwardIcon } from '@lucide/svelte';
	import type { MedalPageView, MedalView } from '#lib/models/medal.ts';
	import MedalCard from '#lib/components/users/medals/MedalCard.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { MediaQuery } from 'svelte/reactivity';

	/** Height a card with a few lines of text needs. */
	const CARD_ROOM = 190;
	const CARD_WIDTH = 288;

	let { categories, showLocked }: { categories: MedalPageView['categories']; showLocked: boolean } =
		$props();

	/** The one medal whose card is open. A click or tap pins it; hover and focus do not. */
	let open = $state<{
		id: string;
		pinned: boolean;
		item: HTMLElement;
		position: string;
	} | null>(null);

	/** On a phone the details open inside the group; on wider screens beside the medal. */
	const phone = new MediaQuery('max-width: 47.99rem');
	let openedAt = 0;

	const groups = $derived(
		categories
			.filter((category) => category.medals.length)
			.map((category) => {
				const earned = category.medals.filter((medal) => medal.earned).length;
				const shown = category.medals.filter(
					(medal) => medal.earned || (showLocked && medal.name !== null)
				);
				// Locked secrets without a hint all look alike, so one icon stands for them
				const hidden = category.medals.filter((medal) => medal.name === null).length;
				if (showLocked && hidden) shown.push(hiddenSecrets(category.id, hidden));
				return { ...category, earned, shown };
			})
	);

	const filled = $derived(groups.filter((category) => category.shown.length));
	const empty = $derived(groups.filter((category) => !category.shown.length));

	function hiddenSecrets(category: string, count: number): MedalView {
		return {
			id: `hidden-${category}`,
			secret: true,
			name: null,
			description: m.medals_secret_count({ count }),
			hint: null,
			iconUrl: null,
			earned: false,
			achievedAt: null,
			firstSeenAt: null
		};
	}

	function show(id: string, trigger: HTMLElement, pinned: boolean) {
		openedAt = window.innerWidth;
		const list = trigger.closest('ul');
		const item = trigger.closest('li');
		if (!list || !item) return;
		// Under the icon, but never past either edge of the list
		const width = Math.min(CARD_WIDTH, list.clientWidth);
		const left = Math.max(0, Math.min(trigger.offsetLeft, list.clientWidth - width));
		// Above the icon instead when the window ends too close under it
		const box = trigger.getBoundingClientRect();
		const below = window.innerHeight - box.bottom;
		const vertical =
			below < CARD_ROOM && box.top > below
				? `bottom:${list.offsetHeight - trigger.offsetTop}px`
				: `top:${trigger.offsetTop + trigger.offsetHeight}px`;
		open = { id, pinned, item, position: `left:${left}px;${vertical};width:${width}px` };
	}

	function hover(event: PointerEvent, id: string) {
		if (event.pointerType !== 'mouse' || open?.pinned || phone.current) return;
		const trigger = (event.currentTarget as HTMLElement).querySelector('button');
		if (trigger) show(id, trigger, false);
	}

	function leave(event: PointerEvent) {
		if (event.pointerType !== 'mouse' || open?.pinned) return;
		if (!(event.currentTarget as HTMLElement).contains(document.activeElement)) open = null;
	}

	function toggle(event: MouseEvent, id: string) {
		if (open?.id === id && open.pinned) open = null;
		else show(id, event.currentTarget as HTMLElement, true);
	}

	function focusOut(event: FocusEvent) {
		// No new target is a tap on something that takes no focus, left to the outside-tap handler
		const next = event.relatedTarget as Node | null;
		if (next && !(event.currentTarget as HTMLElement).contains(next)) open = null;
	}

	function keydown(event: KeyboardEvent) {
		if (event.key !== 'Escape' || !open) return;
		if (open.item.contains(document.activeElement)) open.item.querySelector('button')?.focus();
		// After the focus, which opens the card
		open = null;
	}

	function pointerDown(event: PointerEvent) {
		if (open && !open.item.contains(event.target as Node)) open = null;
	}
</script>

<!-- A phone browser resizes its height while scrolling; only a new width moves the medals -->
<svelte:window
	onkeydown={keydown}
	onresize={() => {
		if (window.innerWidth !== openedAt) open = null;
	}}
/>
<svelte:document onpointerdown={pointerDown} />

<div class="mt-3 grid grid-cols-1 gap-3 tablet-sm:grid-cols-2">
	{#each filled as category (category.id)}
		<section class="rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] p-3 tablet-sm:p-4">
			{@render heading(category, 'text-white')}
			<ul class="relative mt-2 flex flex-wrap gap-2">
				{#each category.shown as medal (medal.id)}
					{const expanded = $derived(open?.id === medal.id)}
					<li
						class="max-tablet-sm:contents"
						onpointerenter={(event) => hover(event, medal.id)}
						onpointerleave={leave}
						onfocusout={focusOut}
					>
						<button
							type="button"
							class="flex size-12 cursor-pointer items-center justify-center rounded-full hover:bg-white/10 {expanded
								? 'bg-white/10 ring-2 ring-white'
								: ''}"
							aria-label="{medal.name ?? m.medals_secret()}{medal.earned
								? ''
								: ` (${m.medals_locked()})`}"
							aria-expanded={expanded}
							onfocus={(event) => {
								if (!expanded) show(medal.id, event.currentTarget, false);
							}}
							onclick={(event) => toggle(event, medal.id)}
						>
							{#if medal.iconUrl}
								<img
									src={medal.iconUrl}
									alt=""
									class="size-11 {medal.earned ? '' : 'opacity-35 grayscale'}"
									width="44"
									height="44"
									loading="lazy"
								/>
							{:else}
								<AwardIcon
									size={30}
									class={medal.earned ? 'text-pink-400' : 'text-gray-600'}
									aria-hidden="true"
								/>
							{/if}
						</button>
						{#if expanded}
							<!-- In the DOM right after its medal, for the keyboard; shown after them all on a phone -->
							<div
								class="order-1 w-full tablet-sm:absolute tablet-sm:z-20 tablet-sm:pt-1"
								style={phone.current ? undefined : open?.position}
							>
								<div class="rounded-[10px] bg-[#1E1E1E] shadow-xl shadow-black/60">
									<MedalCard {medal} showState />
								</div>
							</div>
						{/if}
					</li>
				{/each}
			</ul>
		</section>
	{/each}
</div>

{#if empty.length}
	<div class="mt-3 space-y-2 rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] p-3 tablet-sm:p-4">
		{#each empty as category (category.id)}
			{@render heading(category, 'font-normal text-gray-400')}
		{/each}
	</div>
{/if}

{#snippet heading(category: (typeof groups)[number], style: string)}
	<h3 class="flex items-baseline justify-between gap-2 text-sm font-bold {style}">
		{category.name}
		<span class="text-xs font-normal text-gray-400" aria-hidden="true">
			{category.earned}/{category.medals.length}
		</span>
		<span class="sr-only">
			{m.medals_progress({ earned: category.earned, total: category.medals.length })}
		</span>
	</h3>
{/snippet}
