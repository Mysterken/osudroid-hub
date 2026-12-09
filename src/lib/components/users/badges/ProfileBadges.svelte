<script lang="ts">
	import type { ProfileBadge } from '#lib/models/badge.ts';
	import ContentCard from '#lib/components/layouts/ContentCard.svelte';
	import { tooltip } from '#lib/actions/tooltip.ts';
	import { resolve } from '$app/paths';
	import { ChevronDownIcon } from '@lucide/svelte';

	let { badges = [] }: { badges: ProfileBadge[] } = $props();
	let showAll = $state(false);
	let gridEl = $state<HTMLDivElement | undefined>();
	let cols = $state(4);

	$effect(() => {
		if (!gridEl || typeof ResizeObserver === 'undefined') return;
		const updateCols = () => {
			if (!gridEl) return;
			const width = gridEl.clientWidth;
			if (width > 0) {
				cols = Math.max(2, Math.floor((width + 8) / (152 + 8)));
			}
		};
		updateCols();
		const observer = new ResizeObserver(updateCols);
		observer.observe(gridEl);
		return () => observer.disconnect();
	});

	const defaultVisible = $derived(cols * 2);
	const visibleBadges = $derived(showAll ? badges : badges.slice(0, defaultVisible));

	function isExternal(href: string): boolean {
		return href.startsWith('http://') || href.startsWith('https://');
	}

	function resolveTournamentHref(href: string): string {
		const raw = href.slice('/tournaments/'.length);
		const hashIdx = raw.indexOf('#');
		if (hashIdx === -1) {
			return resolve(`tournaments/${raw}`);
		}
		const slugPart = raw.slice(0, hashIdx);
		const hashPart = raw.slice(hashIdx);
		return `${resolve(`tournaments/${slugPart}`)}${hashPart}`;
	}
</script>

{#snippet badgeVisual(badge: ProfileBadge)}
	{@const tooltipText = badge.awardedAt
		? `${badge.title} (${badge.awardedAt}) — ${badge.description}`
		: `${badge.title} — ${badge.description}`}
	<div
		use:tooltip={{ text: tooltipText }}
		class="group relative h-[40px] w-full rounded-lg overflow-hidden border border-white/15 shadow-sm transition-transform duration-150 hover:scale-[1.03] hover:border-white/40 select-none"
		style={!badge.imageUrl
			? `background: linear-gradient(120deg, ${badge.accentColor}2e 0%, #202028 55%, #16161c 100%); border-color: ${badge.accentColor}88; box-shadow: inset 0 0 14px ${badge.accentColor}26;`
			: undefined}
	>
		{#if badge.imageUrl}
			<img
				src={badge.imageUrl}
				alt={badge.title}
				class="w-full h-full object-cover"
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
					style="background: linear-gradient(95deg, rgba(16, 16, 22, 0.76) 0%, rgba(16, 16, 22, 0.42) 60%, rgba(16, 16, 22, 0.2) 100%);"
				></div>
			{/if}
			<div class="relative z-10 h-full px-3 py-1 flex items-center text-left">
				<div class="min-w-0 flex-1 leading-tight">
					<p
						class="text-[11px] font-extrabold tracking-tight text-white truncate drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
					>
						{badge.shortLabel}
					</p>
					<p
						class="text-[9px] font-bold uppercase tracking-wider truncate drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] flex items-center gap-1"
						style="color: {badge.accentColor};"
					>
						<span
							class="inline-block size-1.5 rounded-full shrink-0"
							style="background-color: {badge.accentColor};"
						></span>
						<span class="truncate">
							{badge.awardedAt
								? `${badge.category} · ${badge.awardedAt.slice(0, 4)}`
								: badge.category}
						</span>
					</p>
				</div>
			</div>
		{/if}
	</div>
{/snippet}

{#if badges.length > 0}
	<ContentCard sx="py-3! px-4! rounded-t-none!">
		<div
			bind:this={gridEl}
			class="grid grid-cols-[repeat(auto-fill,minmax(152px,1fr))] gap-2"
			aria-label="Profile Badges"
		>
			<!-- eslint-disable svelte/no-navigation-without-resolve -->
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
						href={resolveTournamentHref(badge.href)}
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
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		</div>
		{#if badges.length > defaultVisible}
			<div class="mt-2.5 flex justify-center">
				<button
					type="button"
					onclick={() => (showAll = !showAll)}
					aria-expanded={showAll}
					class="inline-flex items-center gap-1.5 h-[28px] px-3 rounded-full bg-white/[0.06] hover:bg-pink-500/15 border border-white/15 hover:border-pink-400/40 text-[11px] font-semibold text-gray-200 hover:text-white transition-all cursor-pointer"
				>
					<span>{showAll ? 'Show less' : `Show ${badges.length - defaultVisible} more`}</span>
					<ChevronDownIcon
						size={13}
						class="text-pink-400 transition-transform duration-200 {showAll ? 'rotate-180' : ''}"
					/>
				</button>
			</div>
		{/if}
	</ContentCard>
{/if}
