<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import type { BadgeCategory, ProfileBadge } from '#lib/models/badge.ts';
	import { tooltip } from '#lib/actions/tooltip.ts';
	import { formatDate } from '#lib/utils/format.ts';
	import { localHref } from '#lib/utils/localHref.ts';
	import { ChevronDownIcon } from '@lucide/svelte';

	let { badges = [], rows = 2 }: { badges: ProfileBadge[]; rows?: number } = $props();
	let showAll = $state(false);
	let gridEl = $state<HTMLDivElement | undefined>();
	let cols = $state(4);

	$effect(() => {
		if (!gridEl || typeof ResizeObserver === 'undefined') return;
		const updateCols = () => {
			if (!gridEl) return;
			const width = gridEl.clientWidth;
			if (width > 0) {
				// Four in a row on a wide card
				cols = width >= 560 ? 4 : Math.max(2, Math.floor((width + 8) / (152 + 8)));
			}
		};
		updateCols();
		const observer = new ResizeObserver(updateCols);
		observer.observe(gridEl);
		return () => observer.disconnect();
	});

	const defaultVisible = $derived(cols * rows);
	const visibleBadges = $derived(showAll ? badges : badges.slice(0, defaultVisible));

	function isExternal(href: string): boolean {
		return href.startsWith('http://') || href.startsWith('https://');
	}

	const CATEGORY_LABELS: Record<BadgeCategory, () => string> = {
		tournament: m.badge_category_tournament,
		role: m.badge_category_role,
		community: m.badge_category_community,
		staff: m.badge_category_staff,
		special: m.badge_category_special
	};
</script>

{#snippet badgeVisual(badge: ProfileBadge)}
	{@const tooltipText = badge.awardedAt
		? `${badge.title} (${formatDate(badge.awardedAt)}) — ${badge.description}`
		: `${badge.title} — ${badge.description}`}
	<div
		use:tooltip={{ text: tooltipText }}
		class="group relative h-full min-h-[40px] w-full rounded-lg bg-[#16161c] overflow-hidden border border-white/15 shadow-sm transition-transform duration-150 hover:scale-[1.03] hover:border-white/40 select-none"
		style={!badge.imageUrl
			? `background: linear-gradient(120deg, ${badge.accentColor}2e 0%, #202028 55%, #16161c 100%); border-color: ${badge.accentColor}88; box-shadow: inset 0 0 14px ${badge.accentColor}26;`
			: undefined}
	>
		{#if badge.imageUrl}
			<img
				src={badge.imageUrl}
				alt={badge.title}
				class="w-full h-[38px] object-cover"
				loading="lazy"
			/>
		{:else}
			{#if badge.backgroundImageUrl}
				<img
					src={badge.backgroundImageUrl}
					alt=""
					aria-hidden="true"
					class="absolute inset-0 w-full h-full object-cover object-center opacity-75 group-hover:opacity-90 transition-opacity duration-200"
					loading="lazy"
				/>
				<div
					class="absolute inset-0"
					style="background: linear-gradient(95deg, rgba(16, 16, 22, 0.86) 0%, rgba(16, 16, 22, 0.8) 70%, rgba(16, 16, 22, 0.35) 100%);"
				></div>
			{/if}
			<div class="relative z-10 h-full px-3 py-1 flex items-center text-left">
				<div class="min-w-0 flex-1 leading-tight">
					<p
						class="text-[11px] font-extrabold tracking-tight text-white wrap-anywhere drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
					>
						{badge.shortLabel}
					</p>
					<p
						class="text-[9px] font-bold uppercase tracking-wider drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] flex items-center gap-1"
						style="color: color-mix(in srgb, {badge.accentColor} 65%, white);"
					>
						<span
							class="inline-block size-1.5 rounded-full shrink-0"
							style="background-color: {badge.accentColor};"
						></span>
						<span class="min-w-0 wrap-anywhere">
							{badge.awardedAt
								? `${CATEGORY_LABELS[badge.category]()} · ${badge.awardedAt.slice(0, 4)}`
								: CATEGORY_LABELS[badge.category]()}
						</span>
					</p>
				</div>
			</div>
		{/if}
	</div>
{/snippet}

{#if badges.length > 0}
	<div class="@container">
		<div
			bind:this={gridEl}
			class="grid grid-cols-[repeat(auto-fill,minmax(152px,1fr))] gap-2 @min-[35rem]:grid-cols-4"
			aria-label={m.profile_badges()}
		>
			{#each visibleBadges as badge (badge.id)}
				{#if badge.href && isExternal(badge.href)}
					<a
						href={badge.href}
						target="_blank"
						rel="noopener noreferrer"
						aria-label={badge.title}
						class="block min-w-0"
					>
						{@render badgeVisual(badge)}
					</a>
				{:else if badge.href && badge.href.startsWith('/tournaments/')}
					<a
						href={localHref(badge.href as `/${string}`)}
						aria-label={badge.title}
						class="block min-w-0"
					>
						{@render badgeVisual(badge)}
					</a>
				{:else if badge.href}
					<a href={badge.href} aria-label={badge.title} class="block min-w-0">
						{@render badgeVisual(badge)}
					</a>
				{:else}
					<div class="min-w-0">
						{@render badgeVisual(badge)}
					</div>
				{/if}
			{/each}
		</div>
		{#if badges.length > defaultVisible}
			<div class="mt-2.5 flex justify-center">
				<button
					type="button"
					onclick={() => (showAll = !showAll)}
					aria-expanded={showAll}
					class="inline-flex items-center gap-1.5 h-[28px] px-3 rounded-full bg-white/[0.06] hover:bg-pink-500/15 border border-white/15 hover:border-pink-400/40 text-[11px] font-semibold text-gray-200 hover:text-white transition-all cursor-pointer"
				>
					<span>
						{showAll ? m.show_less() : m.show_count_more({ count: badges.length - defaultVisible })}
					</span>
					<ChevronDownIcon
						size={13}
						class="text-pink-400 transition-transform duration-200 {showAll ? 'rotate-180' : ''}"
					/>
				</button>
			</div>
		{/if}
	</div>
{/if}
