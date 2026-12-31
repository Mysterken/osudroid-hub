<script lang="ts">
	import { getPlayerAvatarUrl } from '#lib/utils/user.ts';

	interface AvatarPlayer {
		username: string;
		uid?: number;
	}

	interface Props {
		players?: AvatarPlayer[];
		teamName?: string;
		size?: 'xs' | 'card' | 'sm' | 'md' | 'lg';
		highlight?: boolean;
	}

	let { players = [], teamName, size = 'md', highlight = false }: Props = $props();

	const SIZE_CLASS: Record<NonNullable<Props['size']>, string> = {
		xs: 'size-5.5 rounded text-[8px]',
		card: 'size-7 rounded-md text-[10px]',
		sm: 'h-8 w-8 rounded-md text-[10px]',
		md: 'h-10 w-10 rounded-lg text-xs',
		lg: 'h-14 w-14 rounded-xl text-sm'
	};

	const activePlayers = $derived(players.slice(0, 4));
	const imgSize = 128;
	const fallbackLabel = $derived(
		(teamName || activePlayers[0]?.username || '?').trim().slice(0, 2).toUpperCase()
	);
	const titleText = $derived(
		teamName
			? `${teamName}${activePlayers.length ? ` (${activePlayers.map((p) => p.username).join(', ')})` : ''}`
			: activePlayers.map((p) => p.username).join(' & ')
	);

	function initials(name: string): string {
		const trimmed = name.trim();
		return trimmed ? trimmed.slice(0, 1).toUpperCase() : '?';
	}
</script>

<div
	class="relative shrink-0 overflow-hidden border bg-surface-800/80 select-none {SIZE_CLASS[
		size
	]} {highlight ? 'border-emerald-400/70 ring-1 ring-emerald-400/40' : 'border-surface-600/40'}"
	title={titleText}
>
	{#if activePlayers.length === 2}
		<!-- Diagonal 50/50 split for 2v2 teams -->
		<div class="absolute inset-0 overflow-hidden" style="clip-path: polygon(0 0, 100% 0, 0 100%);">
			{#if activePlayers[0].uid}
				<img
					src={getPlayerAvatarUrl(activePlayers[0].uid, imgSize)}
					alt={activePlayers[0].username}
					loading="lazy"
					class="h-full w-full object-cover object-top-left"
				/>
			{:else}
				<div
					class="flex h-full w-full items-start justify-start bg-surface-700/90 p-1 leading-none font-bold text-surface-200"
				>
					{initials(activePlayers[0].username)}
				</div>
			{/if}
		</div>
		<div
			class="absolute inset-0 overflow-hidden"
			style="clip-path: polygon(100% 0, 100% 100%, 0 100%);"
		>
			{#if activePlayers[1].uid}
				<img
					src={getPlayerAvatarUrl(activePlayers[1].uid, imgSize)}
					alt={activePlayers[1].username}
					loading="lazy"
					class="h-full w-full object-cover object-bottom-right"
				/>
			{:else}
				<div
					class="flex h-full w-full items-end justify-end bg-surface-600/80 p-1 leading-none font-bold text-surface-200"
				>
					{initials(activePlayers[1].username)}
				</div>
			{/if}
		</div>
		<svg
			class="pointer-events-none absolute inset-0 h-full w-full"
			viewBox="0 0 100 100"
			preserveAspectRatio="none"
			aria-hidden="true"
		>
			<line x1="100" y1="0" x2="0" y2="100" stroke="rgba(255,255,255,0.45)" stroke-width="3" />
		</svg>
	{:else if activePlayers.length >= 3}
		<!-- 2x2 mosaic for larger rosters (e.g. country / 3v3 / 4v4) -->
		<div class="grid h-full w-full grid-cols-2 grid-rows-2 gap-px bg-surface-900/60">
			{#each activePlayers as member, idx (`${idx}-${member.username}`)}
				<div class="relative overflow-hidden bg-surface-700/80">
					{#if member.uid}
						<img
							src={getPlayerAvatarUrl(member.uid, 128)}
							alt={member.username}
							loading="lazy"
							class="h-full w-full object-cover"
						/>
					{:else}
						<div
							class="flex h-full w-full items-center justify-center text-[8px] font-bold text-surface-200"
						>
							{initials(member.username)}
						</div>
					{/if}
				</div>
			{/each}
			{#if activePlayers.length === 3}
				<div class="bg-surface-800/90"></div>
			{/if}
		</div>
	{:else if activePlayers.length === 1 && activePlayers[0].uid}
		<img
			src={getPlayerAvatarUrl(activePlayers[0].uid, imgSize)}
			alt={activePlayers[0].username}
			loading="lazy"
			class="h-full w-full object-cover"
		/>
	{:else}
		<div
			class="flex h-full w-full items-center justify-center bg-surface-700/80 font-bold text-surface-200"
		>
			{fallbackLabel}
		</div>
	{/if}
</div>
