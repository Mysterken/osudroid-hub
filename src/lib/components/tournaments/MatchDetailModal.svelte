<script lang="ts">
	import type { TournamentMatch } from '#lib/models/tournament.ts';
	import ExternalLink from '#lib/components/ui/ExternalLink.svelte';
	import { resolve } from '$app/paths';
	import { getPlayerAvatarUrl } from '#lib/utils/user.ts';
	import {
		CalendarIcon,
		ExternalLinkIcon,
		HeadphonesIcon,
		RadioIcon,
		ShieldIcon,
		SwordsIcon,
		TvIcon,
		XIcon
	} from '@lucide/svelte';

	let {
		match = null,
		dialog = $bindable()
	}: {
		match: TournamentMatch | null;
		dialog?: HTMLDialogElement;
	} = $props();

	let aWon = $derived(match ? match.scoreA > match.scoreB : false);
	let bWon = $derived(match ? match.scoreB > match.scoreA : false);

	function formatLocalDate(ts?: number): string | null {
		if (!ts) return null;
		return new Date(ts * 1000).toLocaleString();
	}

	function handleBackdropClick(e: MouseEvent) {
		if (e.target === dialog) {
			dialog?.close();
		}
	}
</script>

<dialog
	bind:this={dialog}
	onclick={handleBackdropClick}
	class="backdrop:bg-black/75 backdrop:backdrop-blur-xs bg-transparent p-4 m-auto max-w-2xl w-full max-h-[90vh] overflow-y-auto"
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
						</div>
						{#if match.roomId}
							<p class="text-xs text-gray-400">Room ID: {match.roomId}</p>
						{/if}
					</div>
				</div>

				<button
					type="button"
					onclick={() => dialog?.close()}
					aria-label="Close match details"
					class="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-[#2F2F37] transition-colors"
				>
					<XIcon size={18} />
				</button>
			</header>

			<div class="p-5 flex flex-col gap-5">
				<div
					class="grid grid-cols-[1fr_auto_1fr] items-center gap-4 bg-[#1B1B20] border border-[#32323A] rounded-xl p-4"
				>
					<div class="flex flex-col items-center text-center gap-2 min-w-0">
						{#if match.uidA}
							<img
								src={getPlayerAvatarUrl(match.uidA, 128)}
								alt={match.teamA}
								class="size-14 rounded-xl object-cover bg-gray-800 {aWon
									? 'ring-2 ring-amber-400'
									: ''}"
							/>
						{/if}
						<div class="flex items-center gap-1.5 max-w-full">
							{#if match.countryA}
								<span class="fi fi-{match.countryA.toLowerCase()} rounded-xs shrink-0"></span>
							{/if}
							{#if match.uidA}
								<a
									href={resolve(`users/${match.uidA}`)}
									class="font-bold text-sm tablet-sm:text-base hover:text-pink-300 truncate {aWon
										? 'text-amber-300'
										: 'text-white'}"
								>
									{match.teamA}
								</a>
							{:else}
								<span
									class="font-bold text-sm tablet-sm:text-base truncate {aWon
										? 'text-amber-300'
										: 'text-white'}"
								>
									{match.teamA}
								</span>
							{/if}
						</div>
					</div>

					<div class="flex items-center gap-3 text-3xl font-black px-2">
						<span class={aWon ? 'text-amber-400' : 'text-gray-400'}>{match.scoreA}</span>
						<span class="text-gray-600 text-xl">-</span>
						<span class={bWon ? 'text-amber-400' : 'text-gray-400'}>{match.scoreB}</span>
					</div>

					<div class="flex flex-col items-center text-center gap-2 min-w-0">
						{#if match.uidB}
							<img
								src={getPlayerAvatarUrl(match.uidB, 128)}
								alt={match.teamB}
								class="size-14 rounded-xl object-cover bg-gray-800 {bWon
									? 'ring-2 ring-amber-400'
									: ''}"
							/>
						{/if}
						<div class="flex items-center gap-1.5 max-w-full">
							{#if match.countryB}
								<span class="fi fi-{match.countryB.toLowerCase()} rounded-xs shrink-0"></span>
							{/if}
							{#if match.uidB}
								<a
									href={resolve(`users/${match.uidB}`)}
									class="font-bold text-sm tablet-sm:text-base hover:text-pink-300 truncate {bWon
										? 'text-amber-300'
										: 'text-white'}"
								>
									{match.teamB}
								</a>
							{:else}
								<span
									class="font-bold text-sm tablet-sm:text-base truncate {bWon
										? 'text-amber-300'
										: 'text-white'}"
								>
									{match.teamB}
								</span>
							{/if}
						</div>
					</div>
				</div>

				<div class="grid grid-cols-1 tablet-sm:grid-cols-2 gap-3 text-xs">
					{#if match.date || match.timestamp}
						<div
							class="bg-[#1B1B20] border border-[#32323A] rounded-xl p-3 flex items-center gap-2.5"
						>
							<CalendarIcon size={15} class="text-pink-400 shrink-0" />
							<div>
								<p class="text-gray-400">Match Time</p>
								<p class="font-semibold text-white">
									{match.date ? `${match.date} UTC` : ''}
									{#if formatLocalDate(match.timestamp)}
										<span class="block text-[11px] text-gray-400">
											Local: {formatLocalDate(match.timestamp)}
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
								<p class="text-gray-400">Referee</p>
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
								<p class="text-gray-400">Streamer</p>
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
								<p class="text-gray-400">Commentator</p>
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
										<span class="text-gray-400">{match.teamA} Picks:</span>
										<span class="ml-1 font-bold text-emerald-300">{match.picksA.join(', ')}</span>
									</div>
								{/if}
								{#if match.picksB?.length}
									<div>
										<span class="text-gray-400">{match.teamB} Picks:</span>
										<span class="ml-1 font-bold text-emerald-300">{match.picksB.join(', ')}</span>
									</div>
								{/if}
							</div>
						{/if}
						{#if (match.bansA?.length ?? 0) > 0 || (match.bansB?.length ?? 0) > 0}
							<div class="flex flex-wrap justify-between gap-3">
								{#if match.bansA?.length}
									<div>
										<span class="text-gray-400">{match.teamA} Bans:</span>
										<span class="ml-1 font-bold text-rose-300">{match.bansA.join(', ')}</span>
									</div>
								{/if}
								{#if match.bansB?.length}
									<div>
										<span class="text-gray-400">{match.teamB} Bans:</span>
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
								Map-by-Map Results
							</h3>
						</div>
						<div class="overflow-x-auto">
							<table class="w-full text-xs">
								<thead class="text-[11px] text-gray-400 border-b border-[#2A2A32]">
									<tr>
										<th class="py-2 px-3 text-left font-medium">Map</th>
										<th class="py-2 px-3 text-right font-medium truncate max-w-36">
											{match.teamA}
										</th>
										<th class="py-2 px-3 text-right font-medium truncate max-w-36">
											{match.teamB}
										</th>
									</tr>
								</thead>
								<tbody class="divide-y divide-[#2A2A32]">
									{#each match.maps ?? [] as m, idx (idx)}
										<tr>
											<td class="py-2 px-3 font-bold text-pink-300">
												{m.slot ?? `Map ${idx + 1}`}
											</td>
											<td
												class="py-2 px-3 text-right tabular-nums {m.winner === 'A'
													? 'font-bold text-amber-300'
													: 'text-gray-300'}"
											>
												{m.scoreA !== undefined ? m.scoreA.toLocaleString() : '—'}
											</td>
											<td
												class="py-2 px-3 text-right tabular-nums {m.winner === 'B'
													? 'font-bold text-amber-300'
													: 'text-gray-300'}"
											>
												{m.scoreB !== undefined ? m.scoreB.toLocaleString() : '—'}
											</td>
										</tr>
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
								Watch Stream VOD
								<ExternalLinkIcon size={12} />
							</ExternalLink>
						{/if}
						{#if match.mpLink}
							<ExternalLink
								href={match.mpLink}
								class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#32323A] hover:bg-[#3F3F48] text-white flex items-center gap-1.5 transition-colors"
							>
								Multiplayer Room
								<ExternalLinkIcon size={12} />
							</ExternalLink>
						{/if}
					</div>
				{/if}
			</div>
		</div>
	{/if}
</dialog>
