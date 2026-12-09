<script lang="ts">
	import type { ProfileBadge } from '#lib/models/badge.ts';
	import { tooltip } from '#lib/actions/tooltip.ts';
	import { resolve } from '$app/paths';
	import {
		AwardIcon,
		CodeIcon,
		HeartIcon,
		MedalIcon,
		ShieldIcon,
		SparklesIcon,
		TrophyIcon
	} from '@lucide/svelte';

	let { badges = [] }: { badges: ProfileBadge[] } = $props();
	let showAll = $state(false);

	const DEFAULT_VISIBLE = 8;
	const visibleBadges = $derived(showAll ? badges : badges.slice(0, DEFAULT_VISIBLE));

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
		class="group relative h-[40px] min-w-[126px] max-w-[196px] rounded-lg overflow-hidden border border-white/15 shadow-sm transition-transform duration-150 hover:scale-[1.03] hover:border-white/40 select-none shrink-0"
		style={!badge.imageUrl
			? `background: linear-gradient(120deg, ${badge.accentColor}38 0%, #202028 55%, #16161c 100%); border-color: ${badge.accentColor}66;`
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
			<div
				class="absolute inset-y-0 left-0 w-1"
				style="background-color: {badge.accentColor};"
			></div>
			<div
				class="absolute inset-x-0 top-0 h-[1px] opacity-65"
				style="background: linear-gradient(90deg, {badge.accentColor}, transparent 80%);"
			></div>
			<div class="relative z-10 h-full pl-3 pr-2.5 py-1 flex items-center gap-2 text-left">
				<span
					class="flex items-center justify-center size-6 rounded-md shrink-0 border border-white/10"
					style="background-color: {badge.accentColor}28; color: {badge.accentColor};"
				>
					{#if badge.icon === 'trophy'}
						<TrophyIcon size={13} />
					{:else if badge.icon === 'medal'}
						<MedalIcon size={13} />
					{:else if badge.icon === 'shield'}
						<ShieldIcon size={13} />
					{:else if badge.icon === 'code'}
						<CodeIcon size={13} />
					{:else if badge.icon === 'heart'}
						<HeartIcon size={13} />
					{:else if badge.icon === 'sparkles'}
						<SparklesIcon size={13} />
					{:else}
						<AwardIcon size={13} />
					{/if}
				</span>
				<div class="min-w-0 leading-tight">
					<p class="text-[11px] font-extrabold tracking-tight text-white whitespace-nowrap">
						{badge.shortLabel}
					</p>
					<p
						class="text-[9px] font-semibold uppercase tracking-wider text-gray-300/80 whitespace-nowrap"
					>
						{badge.awardedAt
							? `${badge.category} · ${badge.awardedAt.slice(0, 4)}`
							: badge.category}
					</p>
				</div>
			</div>
		{/if}
	</div>
{/snippet}

{#if badges.length > 0}
	<div class="flex flex-wrap items-center gap-2" aria-label="Profile Badges">
		{#each visibleBadges as badge (badge.id)}
			{#if badge.href && isExternal(badge.href)}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				<a href={badge.href} target="_blank" rel="noopener noreferrer" aria-label={badge.title}>
					{@render badgeVisual(badge)}
				</a>
			{:else if badge.href && badge.href.startsWith('/tournaments/')}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				<a href={resolveTournamentHref(badge.href)} aria-label={badge.title}>
					{@render badgeVisual(badge)}
				</a>
			{:else if badge.href}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				<a href={badge.href} aria-label={badge.title}>
					{@render badgeVisual(badge)}
				</a>
			{:else}
				{@render badgeVisual(badge)}
			{/if}
		{/each}
		{#if badges.length > DEFAULT_VISIBLE}
			<button
				type="button"
				onclick={() => (showAll = !showAll)}
				class="h-[40px] px-3 rounded-lg bg-[#24242D] hover:bg-[#30303B] border border-white/15 text-xs font-semibold text-gray-200 transition-colors cursor-pointer"
			>
				{showAll ? 'Show less' : `+${badges.length - DEFAULT_VISIBLE} more`}
			</button>
		{/if}
	</div>
{/if}
