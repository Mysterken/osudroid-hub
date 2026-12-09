<script lang="ts">
	import SearchBar from '#lib/components/ui/SearchBar.svelte';
	import ExternalLink from '#lib/components/ui/ExternalLink.svelte';
	import ContentLayout from '#lib/components/layouts/ContentLayout.svelte';
	import Footer from '#lib/components/layouts/Footer.svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import type { Tournament, TournamentStanding } from '#lib/models/tournament.ts';
	import { getPlayerAvatarUrl } from '#lib/utils/user.ts';
	import {
		ArrowLeftIcon,
		CalendarIcon,
		CircleAlertIcon,
		ExternalLinkIcon,
		LayersIcon,
		LoaderCircleIcon,
		MedalIcon,
		SearchIcon,
		ShieldIcon,
		TrophyIcon,
		UsersIcon
	} from '@lucide/svelte';

	const slug = $derived(page.params.slug ?? '');

	let isLoading = $state(true);
	let errorMessage = $state<string | null>(null);
	let tournament = $state<Tournament | null>(null);
	let activeTab = $state<'standings' | 'mappools' | 'matches' | 'staff'>('standings');
	let standingsSearch = $state('');

	let podium = $derived(
		(tournament?.standings ?? [])
			.filter((s) => (s.placementRank ?? 999) <= 3)
			.sort((a, b) => (a.placementRank ?? 999) - (b.placementRank ?? 999))
			.slice(0, 3)
	);

	let filteredStandings = $derived.by(() => {
		const list = tournament?.standings ?? [];
		const q = standingsSearch.trim().toLowerCase();
		if (!q) return list;
		return list.filter(
			(s) =>
				s.placement.toLowerCase().includes(q) ||
				(s.teamName?.toLowerCase().includes(q) ?? false) ||
				(s.country?.toLowerCase().includes(q) ?? false) ||
				s.players.some((p) => p.username.toLowerCase().includes(q))
		);
	});

	let totalMaps = $derived(
		(tournament?.mappools ?? []).reduce((sum, round) => sum + round.maps.length, 0)
	);

	let externalLinks = $derived.by(() => {
		const links = tournament?.links;
		if (!links) return [];
		return [
			links.sheet ? { label: 'Google Sheet', url: links.sheet } : null,
			links.bracket ? { label: 'Bracket', url: links.bracket } : null,
			links.discord ? { label: 'Discord', url: links.discord } : null,
			links.stream ? { label: 'Stream', url: links.stream } : null
		].filter((item): item is { label: string; url: string } => item !== null);
	});

	$effect(() => {
		const targetSlug = slug;
		if (!targetSlug) return;

		let cancelled = false;
		isLoading = true;
		errorMessage = null;
		tournament = null;
		activeTab = 'standings';

		fetch(`/api/tournaments/${encodeURIComponent(targetSlug)}`)
			.then(async (res) => {
				if (res.status === 404) {
					throw new Error('Tournament not found.');
				}
				if (!res.ok) {
					throw new Error(`Failed to load tournament (HTTP ${res.status}).`);
				}
				return (await res.json()) as Tournament;
			})
			.then((data) => {
				if (!cancelled) tournament = data;
			})
			.catch((err) => {
				if (!cancelled) {
					errorMessage = err instanceof Error ? err.message : 'Unable to load tournament.';
				}
			})
			.finally(() => {
				if (!cancelled) isLoading = false;
			});

		return () => {
			cancelled = true;
		};
	});

	function podiumStyle(rank: number): { border: string; badge: string; label: string } {
		if (rank === 1) {
			return {
				border: 'border-amber-500/50 bg-amber-500/5',
				badge: 'bg-amber-500/20 text-amber-300',
				label: '1st Place Champion'
			};
		}
		if (rank === 2) {
			return {
				border: 'border-slate-400/40 bg-slate-400/5',
				badge: 'bg-slate-400/20 text-slate-200',
				label: '2nd Place Finalist'
			};
		}
		return {
			border: 'border-orange-500/40 bg-orange-500/5',
			badge: 'bg-orange-500/20 text-orange-300',
			label: '3rd Place'
		};
	}

	function standingBadgeClass(s: TournamentStanding): string {
		const rank = s.placementRank ?? 999;
		if (rank === 1) return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
		if (rank === 2) return 'bg-slate-400/20 text-slate-200 border-slate-400/40';
		if (rank === 3) return 'bg-orange-500/20 text-orange-300 border-orange-500/40';
		if (rank <= 8) return 'bg-pink-500/15 text-pink-300 border-pink-500/30';
		return 'bg-[#1C1C1C] text-gray-300 border-[#3C3C3C]';
	}

	function slotColor(slot: string): string {
		const prefix = slot.slice(0, 2).toUpperCase();
		if (prefix === 'NM') return 'bg-sky-500/20 text-sky-300 border-sky-500/40';
		if (prefix === 'HD') return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
		if (prefix === 'HR') return 'bg-rose-500/20 text-rose-300 border-rose-500/40';
		if (prefix === 'DT') return 'bg-purple-500/20 text-purple-300 border-purple-500/40';
		if (prefix === 'FM') return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
		return 'bg-pink-500/20 text-pink-300 border-pink-500/40';
	}
</script>

<svelte:head>
	<title>{tournament ? `${tournament.name} - osu!droid` : 'Tournament - osu!droid'}</title>
</svelte:head>

<SearchBar />

<ContentLayout>
	<div class="flex flex-col gap-6 py-6">
		<div>
			<a
				href={resolve('tournaments')}
				class="inline-flex items-center gap-1.5 text-sm text-gray-400 hover:text-white transition-colors"
			>
				<ArrowLeftIcon size={15} />
				Back to Tournaments
			</a>
		</div>

		{#if isLoading}
			<div class="bg-[#2A2A2A] rounded-2xl py-24 flex items-center justify-center gap-3">
				<LoaderCircleIcon size={24} class="animate-spin text-pink-500" />
				<span class="text-gray-400">Loading tournament details...</span>
			</div>
		{:else if errorMessage || !tournament}
			<div class="bg-[#2A2A2A] border border-[#3C3C3C] rounded-2xl py-16 px-6 text-center">
				<CircleAlertIcon size={40} class="mx-auto text-red-400 mb-3" />
				<h1 class="text-xl font-bold text-white">{errorMessage ?? 'Tournament not found'}</h1>
				<a
					href={resolve('tournaments')}
					class="inline-block mt-4 px-4 py-2 rounded-lg bg-pink-600 hover:bg-pink-700 text-white text-sm font-semibold"
				>
					Return to Archive
				</a>
			</div>
		{:else}
			<section class="bg-[#2A2A2A] border border-[#3C3C3C] rounded-2xl p-6">
				<div class="flex flex-col tablet-lg:flex-row tablet-lg:items-center justify-between gap-4">
					<div>
						<div class="flex flex-wrap items-center gap-2 mb-2">
							<span
								class="px-2.5 py-0.5 rounded-md text-xs font-bold bg-pink-500/15 text-pink-300 border border-pink-500/30"
							>
								{tournament.shortName}
							</span>
							<span
								class="px-2.5 py-0.5 rounded-md text-xs font-semibold uppercase bg-[#1C1C1C] text-gray-300 border border-gray-700"
							>
								{tournament.format}
							</span>
							<span
								class="px-2.5 py-0.5 rounded-md text-xs font-semibold capitalize bg-emerald-500/10 text-emerald-300 border border-emerald-500/30"
							>
								{tournament.status}
							</span>
						</div>
						<h1 class="text-2xl tablet-sm:text-3xl font-extrabold text-white">
							{tournament.name}
						</h1>
						<div class="flex flex-wrap items-center gap-4 mt-2 text-sm text-gray-400">
							<span class="flex items-center gap-1.5">
								<CalendarIcon size={14} />
								{tournament.startDate}{tournament.endDate ? ` → ${tournament.endDate}` : ''}
							</span>
							<span class="flex items-center gap-1.5">
								<UsersIcon size={14} />
								{tournament.standings.length} standings entries
							</span>
							{#if totalMaps > 0}
								<span class="flex items-center gap-1.5">
									<LayersIcon size={14} />
									{totalMaps} mappool beatmaps
								</span>
							{/if}
						</div>
					</div>

					<div class="flex flex-wrap gap-2">
						{#each externalLinks as link (link.label)}
							<ExternalLink
								href={link.url}
								class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#1F1F1F] hover:bg-[#333333] text-white border border-[#3C3C3C] flex items-center gap-1.5 transition-colors"
							>
								{link.label}
								<ExternalLinkIcon size={13} />
							</ExternalLink>
						{/each}
					</div>
				</div>
			</section>

			{#if podium.length > 0}
				<section class="grid grid-cols-1 tablet-sm:grid-cols-3 gap-4">
					{#each podium as entry, idx (`podium-${idx}-${entry.placement}`)}
						{@const style = podiumStyle(entry.placementRank ?? idx + 1)}
						{@const primaryPlayer = entry.players[0]}
						<div class="rounded-2xl border p-5 flex flex-col gap-3 {style.border}">
							<div class="flex items-center justify-between">
								<span class="px-2.5 py-1 rounded-lg text-xs font-bold {style.badge}">
									{style.label}
								</span>
								<MedalIcon size={18} class="text-white/80" />
							</div>

							<div class="flex items-center gap-3">
								{#if primaryPlayer?.uid}
									<img
										src={getPlayerAvatarUrl(primaryPlayer.uid, 128)}
										alt={primaryPlayer.username}
										class="size-12 rounded-xl object-cover bg-gray-800 shrink-0"
									/>
								{/if}
								<div class="min-w-0">
									{#if entry.teamName}
										<p class="text-xs font-semibold text-gray-400 uppercase tracking-wide truncate">
											{entry.teamName}
										</p>
									{/if}
									<div class="flex flex-wrap gap-x-2 gap-y-1">
										{#each entry.players as p (p.uid ?? p.username)}
											{#if p.uid}
												<a
													href={resolve(`users/${p.uid}`)}
													class="text-lg font-bold text-white hover:text-pink-300 transition-colors truncate"
												>
													{p.username}
												</a>
											{:else}
												<span class="text-lg font-bold text-white truncate">{p.username}</span>
											{/if}
										{/each}
									</div>
									{#if entry.country || primaryPlayer?.country}
										<p class="text-xs text-gray-400">{entry.country ?? primaryPlayer?.country}</p>
									{/if}
								</div>
							</div>
						</div>
					{/each}
				</section>
			{/if}

			<div class="flex flex-wrap gap-2 border-b border-[#3C3C3C] pb-3">
				<button
					type="button"
					onclick={() => (activeTab = 'standings')}
					class="px-4 py-2 rounded-xl text-sm font-semibold transition-colors {activeTab ===
					'standings'
						? 'bg-pink-600 text-white'
						: 'bg-[#2A2A2A] text-gray-300 hover:bg-[#343434]'}"
				>
					Standings ({tournament.standings.length})
				</button>
				{#if (tournament.mappools?.length ?? 0) > 0}
					<button
						type="button"
						onclick={() => (activeTab = 'mappools')}
						class="px-4 py-2 rounded-xl text-sm font-semibold transition-colors {activeTab ===
						'mappools'
							? 'bg-pink-600 text-white'
							: 'bg-[#2A2A2A] text-gray-300 hover:bg-[#343434]'}"
					>
						Mappools ({totalMaps})
					</button>
				{/if}
				{#if (tournament.matches?.length ?? 0) > 0}
					<button
						type="button"
						onclick={() => (activeTab = 'matches')}
						class="px-4 py-2 rounded-xl text-sm font-semibold transition-colors {activeTab ===
						'matches'
							? 'bg-pink-600 text-white'
							: 'bg-[#2A2A2A] text-gray-300 hover:bg-[#343434]'}"
					>
						Matches ({tournament.matches?.length ?? 0})
					</button>
				{/if}
				{#if (tournament.staff?.length ?? 0) > 0}
					<button
						type="button"
						onclick={() => (activeTab = 'staff')}
						class="px-4 py-2 rounded-xl text-sm font-semibold transition-colors {activeTab ===
						'staff'
							? 'bg-pink-600 text-white'
							: 'bg-[#2A2A2A] text-gray-300 hover:bg-[#343434]'}"
					>
						Staff
					</button>
				{/if}
			</div>

			{#if activeTab === 'standings'}
				<section class="bg-[#2A2A2A] border border-[#3C3C3C] rounded-2xl overflow-hidden">
					<div
						class="p-4 border-b border-[#383838] flex flex-col tablet-sm:flex-row tablet-sm:items-center justify-between gap-3"
					>
						<h2 class="text-lg font-bold text-white flex items-center gap-2">
							<TrophyIcon size={18} class="text-pink-400" />
							Final Standings
						</h2>
						<div class="relative w-full tablet-sm:w-72">
							<SearchIcon
								size={15}
								class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
							/>
							<input
								type="search"
								bind:value={standingsSearch}
								placeholder="Filter players or placements..."
								class="w-full pl-8 pr-3 py-1.5 bg-[#1D1D1D] border border-[#3C3C3C] rounded-lg text-sm text-white placeholder-gray-400 focus:outline-none focus:border-pink-500"
							/>
						</div>
					</div>

					{#if filteredStandings.length === 0}
						<div class="py-12 text-center text-gray-400 text-sm">
							{tournament.standings.length === 0
								? 'Standings data is not structured in the archive sheet — check the original Google Sheet link above.'
								: 'No matching participants found.'}
						</div>
					{:else}
						<div class="overflow-x-auto">
							<table class="w-full text-sm">
								<thead class="bg-[#1A1A1A] text-gray-400 border-b border-gray-700">
									<tr>
										<th class="px-5 py-3 text-left font-semibold">Placement</th>
										<th class="px-5 py-3 text-left font-semibold">Player / Team</th>
										<th class="px-5 py-3 text-left font-semibold">Country</th>
										<th class="px-5 py-3 text-right font-semibold">Seed / Rank</th>
									</tr>
								</thead>
								<tbody>
									{#each filteredStandings as entry, i (`standing-${i}-${entry.placement}`)}
										<tr class="border-b border-gray-800 hover:bg-[#333333] transition-colors">
											<td class="px-5 py-3 whitespace-nowrap">
												<span
													class="px-2.5 py-0.5 rounded-md text-xs font-bold border {standingBadgeClass(
														entry
													)}"
												>
													{entry.placement}
												</span>
											</td>
											<td class="px-5 py-3">
												{#if entry.teamName}
													<p class="text-xs font-semibold text-pink-300 mb-0.5">{entry.teamName}</p>
												{/if}
												<div class="flex flex-wrap items-center gap-2">
													{#each entry.players as p (p.uid ?? p.username)}
														{#if p.uid}
															<a
																href={resolve(`users/${p.uid}`)}
																class="text-white font-medium hover:text-pink-300 hover:underline flex items-center gap-2"
															>
																<img
																	src={getPlayerAvatarUrl(p.uid, 128)}
																	alt={p.username}
																	class="size-6 rounded-full object-cover bg-gray-800"
																	loading="lazy"
																/>
																<span>{p.username}</span>
															</a>
														{:else}
															<span class="text-white font-medium">{p.username}</span>
														{/if}
													{/each}
												</div>
											</td>
											<td class="px-5 py-3 text-gray-300">
												{entry.country ?? entry.players[0]?.country ?? '—'}
											</td>
											<td class="px-5 py-3 text-right text-gray-400">
												{#if entry.seed}
													<span>{entry.seed}</span>
												{/if}
												{#if entry.players[0]?.rank}
													<span class="ml-2 text-xs text-gray-500">#{entry.players[0].rank}</span>
												{/if}
												{#if !entry.seed && !entry.players[0]?.rank}
													<span>—</span>
												{/if}
											</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					{/if}
				</section>
			{:else if activeTab === 'mappools'}
				<section class="flex flex-col gap-5">
					{#each tournament.mappools ?? [] as roundGroup (roundGroup.round)}
						<div class="bg-[#2A2A2A] border border-[#3C3C3C] rounded-2xl overflow-hidden">
							<div
								class="px-5 py-3.5 bg-[#1F1F1F] border-b border-[#383838] flex items-center justify-between"
							>
								<h3 class="text-base font-bold text-white">{roundGroup.round}</h3>
								<span class="text-xs text-gray-400">{roundGroup.maps.length} maps</span>
							</div>
							<div class="divide-y divide-[#343434]">
								{#each roundGroup.maps as map, idx (`${roundGroup.round}-${map.slot}-${idx}`)}
									<div
										class="p-4 flex flex-col tablet-sm:flex-row tablet-sm:items-center justify-between gap-3 hover:bg-[#303030] transition-colors"
									>
										<div class="flex items-start tablet-sm:items-center gap-3 min-w-0">
											<span
												class="px-2.5 py-1 rounded-md text-xs font-extrabold border shrink-0 {slotColor(
													map.slot
												)}"
											>
												{map.slot}
											</span>
											<div class="min-w-0">
												{#if map.beatmapsetId && map.beatmapId}
													<a
														href={resolve(
															`leaderboard/beatmapsets/${map.beatmapsetId}/${map.beatmapId}`
														)}
														class="text-sm font-semibold text-white hover:text-pink-300 hover:underline block truncate"
													>
														{map.title}
													</a>
												{:else}
													<p class="text-sm font-semibold text-white truncate">{map.title}</p>
												{/if}
												<p class="text-xs text-gray-400 flex flex-wrap items-center gap-2 mt-0.5">
													{#if map.description}
														<span class="text-gray-300">{map.description}</span>
													{/if}
													{#if map.mapper}
														<span>mapped by {map.mapper}</span>
													{/if}
												</p>
											</div>
										</div>

										<div class="flex items-center gap-3 text-xs shrink-0">
											{#if map.droidSr}
												<span class="px-2 py-1 rounded bg-[#1B1B1B] text-pink-300 font-semibold">
													Droid {map.droidSr.toFixed(2)}★
												</span>
											{/if}
											{#if map.sr}
												<span class="px-2 py-1 rounded bg-[#1B1B1B] text-gray-300 font-semibold">
													PC {map.sr.toFixed(2)}★
												</span>
											{/if}
											{#if map.url}
												<ExternalLink
													href={map.url}
													class="p-1.5 rounded bg-[#1B1B1B] text-gray-300 hover:text-white"
													ariaLabel="Open on osu.ppy.sh"
												>
													<ExternalLinkIcon size={13} />
												</ExternalLink>
											{/if}
										</div>
									</div>
								{/each}
							</div>
						</div>
					{/each}
				</section>
			{:else if activeTab === 'matches'}
				<section class="bg-[#2A2A2A] border border-[#3C3C3C] rounded-2xl divide-y divide-[#343434]">
					{#each tournament.matches ?? [] as m, i (`match-${i}`)}
						<div class="p-4 flex flex-wrap items-center justify-between gap-3 text-sm">
							<div>
								<span class="text-xs text-gray-400 uppercase font-semibold">{m.round}</span>
								<p class="text-white font-semibold mt-0.5">
									{m.teamA} <span class="text-pink-400 mx-1.5">{m.scoreA} - {m.scoreB}</span>
									{m.teamB}
								</p>
							</div>
							{#if m.mpLink}
								<ExternalLink
									href={m.mpLink}
									class="text-xs text-pink-300 hover:underline flex items-center gap-1"
								>
									Match Link <ExternalLinkIcon size={12} />
								</ExternalLink>
							{/if}
						</div>
					{/each}
				</section>
			{:else if activeTab === 'staff'}
				<section class="grid grid-cols-1 tablet-sm:grid-cols-2 gap-4">
					{#each tournament.staff ?? [] as group (group.role)}
						<div class="bg-[#2A2A2A] border border-[#3C3C3C] rounded-2xl p-4">
							<h3 class="text-sm font-bold text-purple-300 flex items-center gap-1.5 mb-2.5">
								<ShieldIcon size={14} />
								{group.role}
							</h3>
							<div class="flex flex-wrap gap-2">
								{#each group.players as p (p.uid ?? p.username)}
									{#if p.uid}
										<a
											href={resolve(`users/${p.uid}`)}
											class="px-2.5 py-1 rounded-lg bg-[#1C1C1C] hover:bg-[#333333] text-xs font-medium text-white"
										>
											{p.username}
										</a>
									{:else}
										<span
											class="px-2.5 py-1 rounded-lg bg-[#1C1C1C] text-xs font-medium text-gray-300"
										>
											{p.username}
										</span>
									{/if}
								{/each}
							</div>
						</div>
					{/each}
				</section>
			{/if}
		{/if}
	</div>
</ContentLayout>

<Footer />
