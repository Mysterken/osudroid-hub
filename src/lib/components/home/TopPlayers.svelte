<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import type { LeaderboardPlayer } from '#lib/services/leaderboardService.ts';
	import { formatNumber, formatPercent } from '#lib/utils/format.ts';
	import { getRankColor } from '#lib/utils/leaderboard.ts';
	import { localHref } from '#lib/utils/localHref.ts';
	import { getPlayerAvatarUrl } from '#lib/utils/user.ts';

	let {
		players,
		wide = false
	}: {
		players: LeaderboardPlayer[] | null | Promise<LeaderboardPlayer[] | null>;
		/** Has the whole width of a desktop, rather than the column beside a tournament. */
		wide?: boolean;
	} = $props();

	// The top 5 on a phone. Two columns read down, then across.
	const LIST = $derived(
		`grid overflow-hidden rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] tablet-sm:grid-flow-col tablet-sm:grid-cols-2 tablet-sm:grid-rows-4 ${wide ? '' : 'desktop-sm:grid-cols-1 desktop-sm:grid-rows-8'}`
	);
	const ROW = $derived(
		`h-11 border-[#3C3C3C] not-first:border-t nth-[n+6]:max-tablet-sm:hidden tablet-sm:nth-[5]:border-t-0 tablet-sm:nth-[n+5]:border-l ${wide ? '' : 'desktop-sm:nth-[5]:border-t desktop-sm:nth-[n+5]:border-l-0'}`
	);
</script>

{#await players}
	<div class={LIST} aria-busy="true" aria-label={m.leaderboard_loading()} role="status">
		{#each { length: 8 }, i (i)}
			<div class="{ROW} flex items-center gap-3 px-4">
				<span class="size-8 animate-pulse rounded-md bg-[#3C3C3C]"></span>
				<span class="h-3 w-28 animate-pulse rounded bg-[#3C3C3C]"></span>
			</div>
		{/each}
	</div>
{:then list}
	{#if list?.length}
		<ol class={LIST}>
			{#each list as player, i (player.userId)}
				<li class={ROW}>
					<a
						href={localHref(`/users/${player.userId}`)}
						class="flex h-full items-center gap-2.5 px-3 transition-colors hover:bg-[#333]"
					>
						<span class="w-6 shrink-0 text-center text-sm font-bold {getRankColor(i + 1)}">
							{i + 1}
						</span>
						<img
							src={getPlayerAvatarUrl(player.userId, 128)}
							alt=""
							class="size-8 shrink-0 rounded-md bg-[#3C3C3C] object-cover"
							loading="lazy"
						/>
						{#if player.country}
							<span class="fi fi-{player.country.toLowerCase()} shrink-0 rounded-xs"></span>
						{/if}
						<span
							class="min-w-0 flex-1 text-sm leading-tight font-semibold text-white wrap-anywhere"
						>
							{player.username}
						</span>
						<span class="shrink-0 text-right text-[13px] leading-tight font-bold text-white">
							{formatNumber(player.pp ?? 0)}pp
							<span class="block text-[11px] font-normal text-gray-400">
								{formatPercent(player.accuracy)}
							</span>
						</span>
					</a>
				</li>
			{/each}
		</ol>
	{:else}
		<p
			class="rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] px-4 py-6 text-center text-sm text-gray-400"
		>
			{m.home_top_players_unavailable()}
		</p>
	{/if}
{/await}
