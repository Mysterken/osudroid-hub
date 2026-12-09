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

	function isExternal(href: string): boolean {
		return href.startsWith('http://') || href.startsWith('https://');
	}
</script>

{#snippet badgeVisual(badge: ProfileBadge)}
	{@const tooltipText = badge.awardedAt
		? `${badge.title} (${badge.awardedAt}) — ${badge.description}`
		: `${badge.title} — ${badge.description}`}
	<div
		use:tooltip={{ text: tooltipText }}
		class="group relative w-[86px] h-[40px] rounded-md overflow-hidden border border-white/15 shadow-sm transition-transform duration-150 hover:scale-105 hover:border-white/40 select-none shrink-0"
		style={!badge.imageUrl
			? `background: linear-gradient(135deg, ${badge.accentColor}40 0%, #1c1c22 70%); border-color: ${badge.accentColor}66;`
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
				class="absolute inset-x-0 top-0 h-[1px] opacity-60"
				style="background: linear-gradient(90deg, transparent, {badge.accentColor}, transparent);"
			></div>
			<div class="relative z-10 h-full px-1.5 py-1 flex items-center gap-1.5 text-left">
				<span
					class="flex items-center justify-center size-5 rounded shrink-0"
					style="background-color: {badge.accentColor}26; color: {badge.accentColor};"
				>
					{#if badge.icon === 'trophy'}
						<TrophyIcon size={12} />
					{:else if badge.icon === 'medal'}
						<MedalIcon size={12} />
					{:else if badge.icon === 'shield'}
						<ShieldIcon size={12} />
					{:else if badge.icon === 'code'}
						<CodeIcon size={12} />
					{:else if badge.icon === 'heart'}
						<HeartIcon size={12} />
					{:else if badge.icon === 'sparkles'}
						<SparklesIcon size={12} />
					{:else}
						<AwardIcon size={12} />
					{/if}
				</span>
				<div class="min-w-0 flex-1 leading-tight">
					<p class="text-[9px] font-extrabold tracking-tight text-white truncate">
						{badge.shortLabel}
					</p>
					<p class="text-[8px] font-medium uppercase tracking-wider text-gray-300/80 truncate">
						{badge.category}
					</p>
				</div>
			</div>
		{/if}
	</div>
{/snippet}

{#if badges.length > 0}
	<div class="flex flex-wrap items-center gap-2" aria-label="Profile Badges">
		{#each badges as badge (badge.id)}
			{#if badge.href && isExternal(badge.href)}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				<a href={badge.href} target="_blank" rel="noopener noreferrer" aria-label={badge.title}>
					{@render badgeVisual(badge)}
				</a>
			{:else if badge.href && badge.href.startsWith('/tournaments/')}
				<a
					href={resolve(`tournaments/${badge.href.slice('/tournaments/'.length)}`)}
					aria-label={badge.title}
				>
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
	</div>
{/if}
