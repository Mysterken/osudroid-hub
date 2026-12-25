<script lang="ts">
	import { AwardIcon } from '@lucide/svelte';
	import type { MedalPageView, MedalView } from '#lib/models/medal.ts';
	import MedalCard from '#lib/components/users/medals/MedalCard.svelte';
	import { m } from '#lib/paraglide/messages.js';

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
		const list = trigger.closest('ul');
		const item = trigger.closest('li');
		if (!list || !item) return;
		// Under the icon, but never past either edge of the list
		const width = Math.min(CARD_WIDTH, list.clientWidth);
		const left = Math.max(0, Math.min(trigger.offsetLeft, list.clientWidth - width));
		const top = trigger.offsetTop + trigger.offsetHeight;
		open = { id, pinned, item, position: `left:${left}px;top:${top}px;width:${width}px` };
	}

	function hover(event: PointerEvent, id: string) {
		if (event.pointerType !== 'mouse' || open?.pinned) return;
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

<svelte:window onkeydown={keydown} onresize={() => (open = null)} />
<svelte:document onpointerdown={pointerDown} />

{#each groups as category (category.id)}
	<section class="mt-3">
		<h3 class="flex items-baseline gap-2 text-sm font-semibold text-gray-200">
			{category.name}
			<span class="text-xs font-normal text-gray-400" aria-hidden="true">
				{category.earned}/{category.medals.length}
			</span>
			<span class="sr-only">
				{m.medals_progress({ earned: category.earned, total: category.medals.length })}
			</span>
		</h3>
		{#if category.shown.length}
			<ul class="relative mt-1 flex flex-wrap gap-1">
				{#each category.shown as medal (medal.id)}
					{@const expanded = open?.id === medal.id}
					<li
						onpointerenter={(event) => hover(event, medal.id)}
						onpointerleave={leave}
						onfocusout={focusOut}
					>
						<button
							type="button"
							class="flex size-11 items-center justify-center rounded-lg hover:bg-white/10 {expanded
								? 'bg-white/10'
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
									class="size-9 {medal.earned ? '' : 'opacity-35 grayscale'}"
									width="36"
									height="36"
									loading="lazy"
								/>
							{:else}
								<AwardIcon
									size={28}
									class={medal.earned ? 'text-pink-400' : 'text-gray-600'}
									aria-hidden="true"
								/>
							{/if}
						</button>
						{#if expanded}
							<div class="absolute z-20 pt-1" style={open?.position}>
								<div class="rounded-[10px] bg-[#2A2A2A] shadow-xl shadow-black/60">
									<MedalCard {medal} showState />
								</div>
							</div>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</section>
{/each}
