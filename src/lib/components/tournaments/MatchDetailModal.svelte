<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { formatNumber, formatPercent, formatDateTime } from '#lib/utils/format.ts';
	import type {
		TournamentMatch,
		TournamentMatchMapScore,
		TournamentMappoolMap,
		TournamentMappoolRound,
		TournamentMatchPlayerScore
	} from '#lib/models/tournament.ts';
	import ExternalLink from '#lib/components/ui/ExternalLink.svelte';
	import TeamAvatar from './TeamAvatar.svelte';
	import {
		getMatchWinner,
		formatSideScore,
		resolveTeamCountryDisplay
	} from '#lib/utils/tournamentFlags.ts';
	import { localHref } from '#lib/utils/localHref.ts';
	import { SvelteSet } from 'svelte/reactivity';
	import {
		CalendarIcon,
		CheckIcon,
		ChevronDownIcon,
		ExternalLinkIcon,
		HeadphonesIcon,
		LinkIcon,
		RadioIcon,
		ShieldIcon,
		SwordsIcon,
		TvIcon,
		XIcon
	} from '@lucide/svelte';

	let {
		match = null,
		mappools = [],
		dialog = $bindable(),
		onclose
	}: {
		match: TournamentMatch | null;
		mappools?: TournamentMappoolRound[];
		dialog?: HTMLDialogElement;
		onclose?: () => void;
	} = $props();

	let expandedMapIndices = new SvelteSet<number>();
	let copiedLink = $state(false);

	$effect(() => {
		void match;
		expandedMapIndices.clear();
		copiedLink = false;
	});

	async function copyMatchLink() {
		if (!match?.id || typeof window === 'undefined' || !navigator.clipboard) return;
		const url = `${window.location.origin}${window.location.pathname}?match=${encodeURIComponent(match.id)}`;
		try {
			await navigator.clipboard.writeText(url);
			copiedLink = true;
			setTimeout(() => {
				copiedLink = false;
			}, 2000);
		} catch {
			// Ignore clipboard failures in restricted contexts
		}
	}

	let matchWinner = $derived(match ? getMatchWinner(match) : undefined);
	let aWon = $derived(matchWinner === 'A');
	let bWon = $derived(matchWinner === 'B');
	let cumulativeTotals = $derived.by(() => {
		if (!match?.winner || !match.maps?.length) return null;
		const pointsWinner =
			match.scoreA > match.scoreB ? 'A' : match.scoreB > match.scoreA ? 'B' : null;
		if (pointsWinner === match.winner) return null;
		const totalA = match.maps.reduce((sum, map) => sum + (map.scoreA ?? 0), 0);
		const totalB = match.maps.reduce((sum, map) => sum + (map.scoreB ?? 0), 0);
		if (totalA === 0 && totalB === 0) return null;
		return { totalA, totalB };
	});

	const sideAPlayers = $derived(
		match?.playersA?.length
			? match.playersA
			: match
				? [{ username: match.teamA, uid: match.uidA }]
				: []
	);
	const sideBPlayers = $derived(
		match?.playersB?.length
			? match.playersB
			: match
				? [{ username: match.teamB, uid: match.uidB }]
				: []
	);

	function findPoolMap(slot?: string): TournamentMappoolMap | undefined {
		if (!slot || mappools.length === 0) return undefined;
		const normSlot = slot.trim().toUpperCase();
		const normRound = (match?.poolRound ?? match?.round ?? '')
			.toLowerCase()
			.replace(/^(winners|losers)\s+/i, '')
			.trim();

		const roundCandidate = mappools.find((r) => {
			const rr = r.round.toLowerCase().trim();
			return rr === normRound || normRound.includes(rr) || rr.includes(normRound);
		});
		if (roundCandidate) {
			const hit = roundCandidate.maps.find((mp) => mp.slot.toUpperCase() === normSlot);
			if (hit) return hit;
		}
		for (const r of mappools) {
			const hit = r.maps.find((mp) => mp.slot.toUpperCase() === normSlot);
			if (hit) return hit;
		}
		return undefined;
	}

	// A 1v1 row can repeat the name and score of its column, kept only for its miss count
	function addsToColumns(map: TournamentMatchMapScore): boolean {
		const adds = (rows: TournamentMatchPlayerScore[] = [], names: string[] = [], column = 0) =>
			rows.length > 1 ||
			rows.some(
				(row) =>
					!names.some((name) => name.toLowerCase() === row.username.toLowerCase()) ||
					row.score !== column ||
					row.miss === undefined ||
					row.accuracy !== undefined ||
					!!row.rank
			);
		// A team of several keeps its button: the row says which of them played
		const names = (team = '', players: { username: string }[] = []) =>
			players.length > 1 ? [] : [team, ...players.map((p) => p.username)];
		return (
			adds(map.playerScoresA, names(match?.teamA, sideAPlayers), map.scoreA) ||
			adds(map.playerScoresB, names(match?.teamB, sideBPlayers), map.scoreB)
		);
	}

	function toggleMapRow(idx: number) {
		if (expandedMapIndices.has(idx)) {
			expandedMapIndices.delete(idx);
		} else {
			expandedMapIndices.add(idx);
		}
	}

	function formatLocalDate(ts?: number): string | null {
		if (!ts) return null;
		return formatDateTime(ts * 1000);
	}

	function handleBackdropClick(e: MouseEvent) {
		if (e.target === dialog) {
			dialog?.close();
		}
	}
</script>

{#snippet playerScore(ps: TournamentMatchPlayerScore)}
	<div class="flex flex-col gap-0.5 text-gray-300">
		<div class="flex items-center justify-between gap-2">
			{#if ps.uid}
				<a href={localHref(`/users/${ps.uid}`)} class="hover:text-pink-300 truncate">
					{ps.username}
				</a>
			{:else}
				<span class="truncate">{ps.username}</span>
			{/if}
			<span class="font-mono tabular-nums text-gray-200">{formatNumber(ps.score)}</span>
		</div>
		{#if ps.accuracy !== undefined}
			<p class="tabular-nums text-gray-400">
				{[
					ps.rank,
					ps.mods?.join(' '),
					formatPercent(ps.accuracy),
					ps.maxCombo !== undefined ? `${formatNumber(ps.maxCombo)}x` : undefined,
					ps.pp !== undefined ? `${ps.pp}pp` : undefined
				]
					.filter(Boolean)
					.join(' · ')}
			</p>
		{/if}
		{#if ps.great !== undefined}
			<p class="tabular-nums text-gray-400">
				Great {ps.great} · OK {ps.ok} · Meh {ps.meh} · Miss {ps.miss}
			</p>
		{/if}
		{#if ps.sliderTicks !== undefined}
			<p class="tabular-nums text-gray-400">
				{m.match_slider_ticks({
					ticks: ps.sliderTicks,
					ticksMax: ps.sliderTicksMax ?? '—',
					ends: ps.sliderEnds ?? '—',
					endsMax: ps.sliderEndsMax ?? '—'
				})}
			</p>
		{/if}
	</div>
{/snippet}

<dialog
	bind:this={dialog}
	onclick={handleBackdropClick}
	onclose={() => onclose?.()}
	class="backdrop:bg-black/75 backdrop:backdrop-blur-xs bg-transparent p-2.5 phone-lg:p-4 m-auto max-w-2xl w-full max-h-[90vh] overflow-y-auto"
>
	{#if match}
		<div
			class="bg-[#242429] border border-[#3E3E46] rounded-2xl shadow-2xl overflow-hidden text-white"
		>
			<header
				class="px-5 py-4 bg-[#1A1A1F] border-b border-[#34343B] flex items-center justify-between gap-3"
			>
				<div class="flex items-center gap-2.5 min-w-0">
					<SwordsIcon size={18} class="text-pink-400 shrink-0" />
					<div class="min-w-0">
						<div class="flex items-center gap-2">
							{#if match.id}
								<span
									class="px-2 py-0.5 rounded bg-pink-500/20 text-pink-300 text-xs font-extrabold"
								>
									{match.id}
								</span>
							{/if}
							<h2 class="text-base font-bold truncate">{match.round}</h2>
							{#if match.resultType === 'wbd'}
								<span
									class="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 text-xs font-bold shrink-0"
								>
									{m.result_wbd()}
								</span>
							{:else if match.resultType === 'forfeit'}
								<span
									class="px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 text-xs font-bold shrink-0"
								>
									{m.result_forfeit()}
								</span>
							{:else if match.resultType === 'dq'}
								<span
									class="px-2 py-0.5 rounded bg-red-500/20 text-red-300 text-xs font-bold shrink-0"
								>
									{m.result_dq()}
								</span>
							{/if}
						</div>
						{#if match.roomId}
							<p class="text-xs text-gray-400">{m.match_room_id({ id: match.roomId })}</p>
						{/if}
					</div>
				</div>

				<div class="flex items-center gap-1.5 shrink-0">
					{#if match.id}
						<button
							type="button"
							onclick={copyMatchLink}
							aria-label={m.match_copy_link_label()}
							class="px-2.5 py-1.5 rounded-lg text-xs font-medium text-gray-300 hover:text-white bg-[#2B2B33] hover:bg-[#363640] border border-[#3E3E48] flex items-center gap-1.5 transition-colors cursor-pointer"
						>
							{#if copiedLink}
								<CheckIcon size={13} class="text-emerald-400" />
								<span class="text-emerald-300">{m.match_copied()}</span>
							{:else}
								<LinkIcon size={13} />
								<span class="hidden phone-lg:inline">{m.match_copy_link()}</span>
							{/if}
						</button>
					{/if}
					<button
						type="button"
						onclick={() => dialog?.close()}
						aria-label={m.match_close()}
						class="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-[#2F2F37] transition-colors"
					>
						<XIcon size={18} />
					</button>
				</div>
			</header>

			<div class="p-3.5 phone-lg:p-5 flex flex-col gap-4 phone-lg:gap-5">
				<div
					class="grid grid-cols-1 phone-lg:grid-cols-[1fr_auto_1fr] items-center gap-3 phone-lg:gap-4 bg-[#1B1B20] border border-[#32323A] rounded-xl p-3.5 phone-lg:p-4"
				>
					<div class="flex flex-col items-center text-center gap-2 min-w-0">
						<TeamAvatar players={sideAPlayers} teamName={match.teamA} size="lg" highlight={aWon} />
						<div class="flex items-center gap-1.5 max-w-full">
							{#each resolveTeamCountryDisplay(sideAPlayers, match.countryA).codes as code (code)}
								<span class="fi fi-{code.toLowerCase()} rounded-xs shrink-0"></span>
							{/each}
							{#if match.uidA}
								<a
									href={localHref(`/users/${match.uidA}`)}
									class="font-bold text-sm tablet-sm:text-base hover:text-pink-300 line-clamp-2 break-words {aWon
										? 'text-amber-300'
										: 'text-white'}"
								>
									{match.teamA}
								</a>
							{:else}
								<span
									class="font-bold text-sm tablet-sm:text-base line-clamp-2 break-words {aWon
										? 'text-amber-300'
										: 'text-white'}"
								>
									{match.teamA}
								</span>
							{/if}
						</div>
						{#if sideAPlayers.length > 1}
							<div class="flex flex-wrap justify-center gap-1.5 text-[11px] text-gray-300">
								{#each sideAPlayers as member, mi (`a-${mi}-${member.username}`)}
									{#if member.uid}
										<a
											href={localHref(`/users/${member.uid}`)}
											class="px-1.5 py-0.5 rounded bg-[#26262E] hover:text-pink-300 transition-colors"
										>
											{member.username}
										</a>
									{:else}
										<span class="px-1.5 py-0.5 rounded bg-[#26262E]">{member.username}</span>
									{/if}
								{/each}
							</div>
						{/if}
					</div>

					<div class="flex flex-col items-center justify-center gap-1 px-2">
						<div
							class="flex items-center justify-center gap-3 text-2xl phone-lg:text-3xl font-black"
						>
							<span class={aWon ? 'text-amber-400' : 'text-gray-400'}>
								{formatSideScore(match, 'A')}
							</span>
							<span class="text-gray-600 text-xl">-</span>
							<span class={bWon ? 'text-amber-400' : 'text-gray-400'}>
								{formatSideScore(match, 'B')}
							</span>
						</div>
						{#if cumulativeTotals}
							<span class="text-[11px] text-gray-400 font-medium whitespace-nowrap">
								{m.match_total({
									totalA: formatNumber(cumulativeTotals.totalA),
									totalB: formatNumber(cumulativeTotals.totalB)
								})}
							</span>
						{/if}
					</div>

					<div class="flex flex-col items-center text-center gap-2 min-w-0">
						<TeamAvatar players={sideBPlayers} teamName={match.teamB} size="lg" highlight={bWon} />
						<div class="flex items-center gap-1.5 max-w-full">
							{#each resolveTeamCountryDisplay(sideBPlayers, match.countryB).codes as code (code)}
								<span class="fi fi-{code.toLowerCase()} rounded-xs shrink-0"></span>
							{/each}
							{#if match.uidB}
								<a
									href={localHref(`/users/${match.uidB}`)}
									class="font-bold text-sm tablet-sm:text-base hover:text-pink-300 line-clamp-2 break-words {bWon
										? 'text-amber-300'
										: 'text-white'}"
								>
									{match.teamB}
								</a>
							{:else}
								<span
									class="font-bold text-sm tablet-sm:text-base line-clamp-2 break-words {bWon
										? 'text-amber-300'
										: 'text-white'}"
								>
									{match.teamB}
								</span>
							{/if}
						</div>
						{#if sideBPlayers.length > 1}
							<div class="flex flex-wrap justify-center gap-1.5 text-[11px] text-gray-300">
								{#each sideBPlayers as member, mi (`b-${mi}-${member.username}`)}
									{#if member.uid}
										<a
											href={localHref(`/users/${member.uid}`)}
											class="px-1.5 py-0.5 rounded bg-[#26262E] hover:text-pink-300 transition-colors"
										>
											{member.username}
										</a>
									{:else}
										<span class="px-1.5 py-0.5 rounded bg-[#26262E]">{member.username}</span>
									{/if}
								{/each}
							</div>
						{/if}
					</div>
				</div>

				<div class="grid grid-cols-1 tablet-sm:grid-cols-2 gap-3 text-xs">
					{#if match.date || match.timestamp}
						{@const localDate = formatLocalDate(match.timestamp)}
						<div
							class="bg-[#1B1B20] border border-[#32323A] rounded-xl p-3 flex items-center gap-2.5"
						>
							<CalendarIcon size={15} class="text-pink-400 shrink-0" />
							<div>
								<p class="text-gray-400">{m.match_time()}</p>
								<p class="font-semibold text-white">
									{match.date ? `${match.date} UTC` : ''}
									{#if localDate}
										<span class="block text-[11px] text-gray-400">
											{m.match_local_time({ date: localDate })}
										</span>
									{/if}
								</p>
							</div>
						</div>
					{/if}

					{#if match.referee}
						<div
							class="bg-[#1B1B20] border border-[#32323A] rounded-xl p-3 flex items-center gap-2.5"
						>
							<ShieldIcon size={15} class="text-purple-400 shrink-0" />
							<div>
								<p class="text-gray-400">{m.referee()}</p>
								<p class="font-semibold text-white">{match.referee}</p>
							</div>
						</div>
					{/if}

					{#if match.streamer}
						<div
							class="bg-[#1B1B20] border border-[#32323A] rounded-xl p-3 flex items-center gap-2.5"
						>
							<RadioIcon size={15} class="text-emerald-400 shrink-0" />
							<div>
								<p class="text-gray-400">{m.streamer()}</p>
								<p class="font-semibold text-white">{match.streamer}</p>
							</div>
						</div>
					{/if}

					{#if match.commentator}
						<div
							class="bg-[#1B1B20] border border-[#32323A] rounded-xl p-3 flex items-center gap-2.5"
						>
							<HeadphonesIcon size={15} class="text-sky-400 shrink-0" />
							<div>
								<p class="text-gray-400">{m.commentator()}</p>
								<p class="font-semibold text-white">{match.commentator}</p>
							</div>
						</div>
					{/if}
				</div>

				{#if (match.bansA?.length ?? 0) > 0 || (match.bansB?.length ?? 0) > 0 || (match.picksA?.length ?? 0) > 0 || (match.picksB?.length ?? 0) > 0}
					<div
						class="bg-[#1B1B20] border border-[#32323A] rounded-xl p-3 text-xs flex flex-col gap-2"
					>
						{#if (match.picksA?.length ?? 0) > 0 || (match.picksB?.length ?? 0) > 0}
							<div class="flex flex-wrap justify-between gap-3">
								{#if match.picksA?.length}
									<div>
										<span class="text-gray-400">{m.match_picks({ team: match.teamA })}</span>
										<span class="ml-1 font-bold text-emerald-300">{match.picksA.join(', ')}</span>
									</div>
								{/if}
								{#if match.picksB?.length}
									<div>
										<span class="text-gray-400">{m.match_picks({ team: match.teamB })}</span>
										<span class="ml-1 font-bold text-emerald-300">{match.picksB.join(', ')}</span>
									</div>
								{/if}
							</div>
						{/if}
						{#if (match.bansA?.length ?? 0) > 0 || (match.bansB?.length ?? 0) > 0}
							<div class="flex flex-wrap justify-between gap-3">
								{#if match.bansA?.length}
									<div>
										<span class="text-gray-400">{m.match_bans({ team: match.teamA })}</span>
										<span class="ml-1 font-bold text-rose-300">{match.bansA.join(', ')}</span>
									</div>
								{/if}
								{#if match.bansB?.length}
									<div>
										<span class="text-gray-400">{m.match_bans({ team: match.teamB })}</span>
										<span class="ml-1 font-bold text-rose-300">{match.bansB.join(', ')}</span>
									</div>
								{/if}
							</div>
						{/if}
					</div>
				{/if}

				{#if (match.maps?.length ?? 0) > 0}
					<div class="bg-[#1B1B20] border border-[#32323A] rounded-xl overflow-hidden">
						<div class="px-3.5 py-2 bg-[#16161B] border-b border-[#2F2F37]">
							<h3 class="text-xs font-bold uppercase tracking-wider text-gray-300">
								{m.match_map_results()}
							</h3>
						</div>
						<div class="overflow-x-auto">
							<table class="w-full text-xs">
								<thead class="text-[11px] text-gray-400 border-b border-[#2A2A32]">
									<tr>
										<th class="py-2 px-2.5 phone-lg:px-3 text-left font-medium w-full">
											{m.match_map()}
										</th>
										<th
											class="py-2 px-2.5 phone-lg:px-3 text-right font-medium w-px whitespace-nowrap"
										>
											<span class="inline-block align-bottom truncate max-w-24 phone-lg:max-w-40">
												{match.teamA}
											</span>
										</th>
										<th
											class="py-2 px-2.5 phone-lg:px-3 text-right font-medium w-px whitespace-nowrap"
										>
											<span class="inline-block align-bottom truncate max-w-24 phone-lg:max-w-40">
												{match.teamB}
											</span>
										</th>
									</tr>
								</thead>
								<tbody class="divide-y divide-[#2A2A32]">
									{#each match.maps ?? [] as map, idx (idx)}
										{@const poolMap = findPoolMap(map.slot)}
										{@const hasPlayerScores = addsToColumns(map)}
										{@const isExpanded = expandedMapIndices.has(idx)}
										<tr>
											<td class="py-2 px-2.5 phone-lg:px-3 align-top w-full">
												<div class="flex flex-wrap items-center gap-1.5">
													<span class="font-bold text-pink-300">
														{map.slot ?? m.match_map_number({ number: idx + 1 })}
													</span>
													{#if map.pickedBy === 'A'}
														<span
															class="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 text-[10px] font-semibold"
															title={m.match_picked_by({ team: match.teamA })}
														>
															{m.match_pick_a()}
														</span>
													{:else if map.pickedBy === 'B'}
														<span
															class="px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-300 text-[10px] font-semibold"
															title={m.match_picked_by({ team: match.teamB })}
														>
															{m.match_pick_b()}
														</span>
													{:else if map.pickedBy === 'TB'}
														<span
															class="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px] font-semibold"
														>
															{m.match_tiebreaker()}
														</span>
													{/if}
													{#if hasPlayerScores}
														<button
															type="button"
															onclick={() => toggleMapRow(idx)}
															aria-expanded={isExpanded}
															class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#272730] hover:bg-[#33333E] text-[10px] text-gray-300 cursor-pointer"
															title={m.match_toggle_players()}
														>
															<span>{m.players()}</span>
															<ChevronDownIcon
																size={11}
																class="transition-transform {isExpanded ? 'rotate-180' : ''}"
															/>
														</button>
													{/if}
												</div>
												{#if poolMap}
													<div class="mt-0.5 text-[11px] text-gray-400 line-clamp-2 break-words">
														{#if poolMap.url}
															<ExternalLink
																href={poolMap.url}
																class="hover:text-pink-300 transition-colors"
															>
																{poolMap.title}
															</ExternalLink>
														{:else}
															<span>{poolMap.title}</span>
														{/if}
													</div>
												{/if}
											</td>
											<td
												class="py-2 px-2.5 phone-lg:px-3 text-right tabular-nums align-top w-px whitespace-nowrap {map.winner ===
												'A'
													? 'font-bold text-amber-300'
													: 'text-gray-300'}"
											>
												{map.scoreA !== undefined ? formatNumber(map.scoreA) : '—'}
											</td>
											<td
												class="py-2 px-2.5 phone-lg:px-3 text-right tabular-nums align-top w-px whitespace-nowrap {map.winner ===
												'B'
													? 'font-bold text-amber-300'
													: 'text-gray-300'}"
											>
												{map.scoreB !== undefined ? formatNumber(map.scoreB) : '—'}
											</td>
										</tr>
										{#if isExpanded && hasPlayerScores}
											<tr class="bg-[#15151A]">
												<td colspan={3} class="px-3 py-2.5">
													<div class="grid grid-cols-1 tablet-sm:grid-cols-2 gap-3 text-[11px]">
														<div class="space-y-1">
															<p
																class="text-[10px] uppercase tracking-wide text-gray-400 font-semibold"
															>
																{match.teamA}
															</p>
															{#each map.playerScoresA ?? [] as ps, psi (`psa-${psi}-${ps.username}`)}
																{@render playerScore(ps)}
															{/each}
														</div>
														<div class="space-y-1">
															<p
																class="text-[10px] uppercase tracking-wide text-gray-400 font-semibold"
															>
																{match.teamB}
															</p>
															{#each map.playerScoresB ?? [] as ps, psi (`psb-${psi}-${ps.username}`)}
																{@render playerScore(ps)}
															{/each}
														</div>
													</div>
												</td>
											</tr>
										{/if}
									{/each}
								</tbody>
							</table>
						</div>
					</div>
				{/if}

				{#if match.vodUrl || match.mpLink}
					<div class="flex flex-wrap gap-2 justify-end pt-2 border-t border-[#34343B]">
						{#if match.vodUrl}
							<ExternalLink
								href={match.vodUrl}
								class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white flex items-center gap-1.5 transition-colors"
							>
								<TvIcon size={14} />
								{m.match_watch_vod()}
								<ExternalLinkIcon size={12} />
							</ExternalLink>
						{/if}
						{#if match.mpLink}
							<ExternalLink
								href={match.mpLink}
								class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#32323A] hover:bg-[#3F3F48] text-white flex items-center gap-1.5 transition-colors"
							>
								{m.match_mp_room()}
								<ExternalLinkIcon size={12} />
							</ExternalLink>
						{/if}
					</div>
				{/if}
			</div>
		</div>
	{/if}
</dialog>
