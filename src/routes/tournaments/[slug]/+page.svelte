<script lang="ts">
	import { countTournamentPlayers } from '#lib/utils/tournamentPlayers.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { formatNumber } from '#lib/utils/format.ts';
	import {
		formatMappoolTab,
		formatPlacement,
		formatStaffRole
	} from '#lib/utils/tournamentLabels.ts';
	import Seo from '#lib/components/layouts/Seo.svelte';
	import SearchBar from '#lib/components/ui/SearchBar.svelte';
	import ExternalLink from '#lib/components/ui/ExternalLink.svelte';
	import ContentLayout from '#lib/components/layouts/ContentLayout.svelte';
	import Footer from '#lib/components/layouts/Footer.svelte';
	import TournamentBanner from '#lib/components/tournaments/TournamentBanner.svelte';
	import TournamentBracket from '#lib/components/tournaments/TournamentBracket.svelte';
	import TournamentRanking from '#lib/components/tournaments/TournamentRanking.svelte';
	import TournamentMappools from '#lib/components/tournaments/TournamentMappools.svelte';
	import MatchDetailModal from '#lib/components/tournaments/MatchDetailModal.svelte';
	import TeamAvatar from '#lib/components/tournaments/TeamAvatar.svelte';
	import { page } from '$app/state';
	import { afterNavigate, goto } from '$app/navigation';
	import { localHref } from '#lib/utils/localHref.ts';
	import { compareSeeds } from '#lib/utils/tournamentRanking.ts';
	import { buildTournamentDetailSeo } from '#lib/utils/tournamentSeo.ts';
	import {
		buildTournamentSearch,
		parseTournamentUrl,
		type TournamentTab
	} from '#lib/utils/tournamentUrl.ts';
	import {
		getStandingsEntityLabel,
		resolveTeamCountryDisplay
	} from '#lib/utils/tournamentFlags.ts';
	import { onMount, tick } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import type { PageData } from './$types';
	import type { TournamentMatch, TournamentStanding } from '#lib/models/tournament.ts';
	import {
		hasCurrentStandings,
		type CurrentStanding
	} from '#lib/utils/tournamentCurrentStandings.ts';
	import {
		ArrowDownIcon,
		ArrowLeftIcon,
		ArrowUpDownIcon,
		ArrowUpIcon,
		BookOpenIcon,
		ChevronDownIcon,
		ExternalLinkIcon,
		MedalIcon,
		SearchIcon,
		ShieldIcon,
		TrophyIcon
	} from '@lucide/svelte';

	type StandingSortCol = 'placement' | 'name' | 'country' | 'seed';

	let { data }: { data: PageData } = $props();

	const tournament = $derived(data.tournament);
	const uidAliases = $derived(data.uidAliases);

	function findMatchedAlias(
		uid: number | undefined,
		username: string,
		normalizedQuery: string
	): string | null {
		if (!normalizedQuery || !uid || username.toLowerCase().includes(normalizedQuery)) return null;
		return uidAliases[uid]?.find((alias) => alias.toLowerCase().includes(normalizedQuery)) ?? null;
	}

	// The server never sees the fragment, so apply it only once mounted to match the SSR markup.
	let mounted = $state(false);
	onMount(() => {
		mounted = true;
	});

	// Everything the URL can select is derived from it, so reloads and back/forward just work.
	const view = $derived(
		parseTournamentUrl(tournament, page.url.searchParams, mounted ? page.url.hash : '')
	);
	const activeTab = $derived(view.tab);
	const selectedMatch = $derived(view.match);
	const qualifierView = $derived(view.qualifiersView);
	const highlightedTarget = $derived(view.highlight);

	function viewHref(params: Parameters<typeof buildTournamentSearch>[1]): string {
		// The current path, not resolve(), so localized paths such as /fr/... stay as they are
		return `${page.url.pathname}${buildTournamentSearch(page.url.searchParams, params)}`;
	}

	let standingsSearch = $state('');
	let standingsSortCol = $state<StandingSortCol>('placement');
	let standingsSortDir = $state<'asc' | 'desc'>('asc');

	let qualifiersSearch = $state('');
	let qualSortKey = $state<string>('seed');
	let qualSortDir = $state<'asc' | 'desc'>('asc');

	let rulesOpen = $state(false);

	let matchDialog: HTMLDialogElement | undefined = $state();

	$effect(() => {
		void tournament.slug;
		qualSortKey = 'seed';
		qualSortDir = 'asc';
		standingsSortCol = 'placement';
		standingsSortDir = 'asc';
	});

	/** URL of the current tab and sub-tab, with the given parts changed. */
	function currentViewHref(params: { round?: string | null; match?: string | null }): string {
		const url = page.url.searchParams;
		return viewHref({
			tab: activeTab,
			view: url.get('view'),
			round: url.get('round'),
			match: selectedMatch?.id,
			...params
		});
	}

	function openMatch(match: TournamentMatch) {
		if (!match.id) return;
		goto(currentViewHref({ match: match.id }), {
			reset: false,
			state: { openedMatch: true },
			persistState: true
		});
	}

	function handleMatchModalClose() {
		// Back/forward already changed the URL and closed the dialog
		if (!selectedMatch || matchDialog?.open) return;
		if (page.state.openedMatch) {
			// Undo the entry openMatch() added
			history.back();
		} else {
			// Opened from a direct link: the previous entry may be another site
			goto(currentViewHref({ match: null }), { replace: true, reset: false });
		}
	}

	function handleBracketRoundChange(round: string) {
		if (activeTab !== 'matches' || selectedMatch) return;
		goto(currentViewHref({ round }), { replace: true, reset: false });
	}

	$effect(() => {
		if (!matchDialog) return;
		if (selectedMatch) {
			if (!matchDialog.open) matchDialog.showModal();
		} else if (matchDialog.open) {
			matchDialog.close();
		}
	});

	function toggleStandingsSort(col: StandingSortCol) {
		if (standingsSortCol === col) {
			standingsSortDir = standingsSortDir === 'asc' ? 'desc' : 'asc';
		} else {
			standingsSortCol = col;
			standingsSortDir = 'asc';
		}
	}

	function toggleQualSort(key: string) {
		if (qualSortKey === key) {
			qualSortDir = qualSortDir === 'asc' ? 'desc' : 'asc';
		} else {
			qualSortKey = key;
			qualSortDir = key === 'seed' ? 'asc' : 'desc';
		}
	}

	function parseSeedNumber(seed?: string): number {
		if (!seed) return Number.MAX_SAFE_INTEGER;
		const digits = seed.replace(/[^\d]/g, '');
		return digits ? Number(digits) : Number.MAX_SAFE_INTEGER;
	}

	let podium = $derived(
		tournament.standings
			.filter((s) => (s.placementRank ?? 999) <= 3)
			.sort((a, b) => (a.placementRank ?? 999) - (b.placementRank ?? 999))
			.slice(0, 3)
	);

	let filteredStandings = $derived.by(() => {
		const list = tournament.standings;
		const q = standingsSearch.trim().toLowerCase();
		const filtered = q
			? list.filter(
					(s) =>
						(!s.current && s.placement.toLowerCase().includes(q)) ||
						standingLabel(s).toLowerCase().includes(q) ||
						(s.teamName?.toLowerCase().includes(q) ?? false) ||
						(s.country?.toLowerCase().includes(q) ?? false) ||
						resolveTeamCountryDisplay(s.players, s.countryCode, s.country, tournament.format)
							.tooltip.toLowerCase()
							.includes(q) ||
						s.players.some(
							(p) =>
								p.username.toLowerCase().includes(q) ||
								findMatchedAlias(p.uid, p.username, q) !== null
						)
				)
			: [...list];

		filtered.sort((a, b) => {
			let cmp: number;
			if (standingsSortCol === 'name') {
				const nameA = (a.teamName || a.players[0]?.username || '').toLowerCase();
				const nameB = (b.teamName || b.players[0]?.username || '').toLowerCase();
				cmp = nameA.localeCompare(nameB);
			} else if (standingsSortCol === 'country') {
				const cA = resolveTeamCountryDisplay(
					a.players,
					a.countryCode,
					a.country,
					tournament.format
				).label.toLowerCase();
				const cB = resolveTeamCountryDisplay(
					b.players,
					b.countryCode,
					b.country,
					tournament.format
				).label.toLowerCase();
				cmp = cA.localeCompare(cB);
			} else if (standingsSortCol === 'seed') {
				const sA = parseSeedNumber(a.seed);
				const sB = parseSeedNumber(b.seed);
				const rA = a.players[0]?.rank ?? Number.MAX_SAFE_INTEGER;
				const rB = b.players[0]?.rank ?? Number.MAX_SAFE_INTEGER;
				cmp = sA !== sB ? sA - sB : rA - rB;
			} else {
				cmp =
					(a.current?.group ?? a.placementRank ?? 999) -
					(b.current?.group ?? b.placementRank ?? 999);
			}
			return standingsSortDir === 'asc' ? cmp : -cmp;
		});

		return filtered;
	});

	const hasIndvQualifiers = $derived((tournament.qualifiers?.length ?? 0) > 0);
	const hasTeamQualifiers = $derived((tournament.teamQualifiers?.length ?? 0) > 0);

	const activeQualifiers = $derived.by(() => {
		if (qualifierView === 'team' && hasTeamQualifiers) {
			return tournament.teamQualifiers ?? [];
		}
		if (hasIndvQualifiers) {
			return tournament.qualifiers ?? [];
		}
		return tournament.teamQualifiers ?? [];
	});

	let filteredQualifiers = $derived.by(() => {
		const list = activeQualifiers;
		const bySeed = compareSeeds(list);
		const q = qualifiersSearch.trim().toLowerCase();
		const filtered = q
			? list.filter(
					(entry) =>
						entry.username.toLowerCase().includes(q) ||
						(entry.group?.toLowerCase().includes(q) ?? false) ||
						findMatchedAlias(entry.uid, entry.username, q) !== null
				)
			: [...list];

		filtered.sort((a, b) => {
			let cmp: number;
			if (qualSortKey === 'total') {
				const vA = a.totalScore ?? a.zSum ?? -1;
				const vB = b.totalScore ?? b.zSum ?? -1;
				cmp = vA - vB;
			} else if (qualSortKey.startsWith('slot:')) {
				const slot = qualSortKey.slice(5);
				const vA = a.mapScores?.[slot]?.score ?? -1;
				const vB = b.mapScores?.[slot]?.score ?? -1;
				cmp = vA - vB;
			} else {
				cmp = bySeed(a, b);
			}
			return qualSortDir === 'asc' ? cmp : -cmp;
		});

		return filtered;
	});

	let qualifierSlots = $derived.by(() => {
		const slots = new SvelteSet<string>();
		for (const q of activeQualifiers) {
			if (!q.mapScores) continue;
			for (const slot of Object.keys(q.mapScores)) {
				slots.add(slot);
			}
		}
		return [...slots];
	});

	let totalMaps = $derived(
		(tournament.mappools ?? []).reduce((sum, round) => sum + round.maps.length, 0)
	);

	let totalStaff = $derived(
		(tournament.staff ?? []).reduce((sum, group) => sum + group.players.length, 0)
	);

	let externalLinks = $derived.by(() => {
		const links = tournament.links;
		return [
			links.sheet ? { label: m.link_google_sheet(), url: links.sheet } : null,
			links.bracket ? { label: m.bracket(), url: links.bracket } : null,
			links.discord ? { label: 'Discord', url: links.discord } : null,
			links.stream ? { label: m.link_stream(), url: links.stream } : null,
			links.wiki ? { label: m.link_rules(), url: links.wiki } : null,
			links.results ? { label: m.link_results(), url: links.results } : null,
			links.forum ? { label: m.link_forum(), url: links.forum } : null
		].filter((item): item is { label: string; url: string } => item !== null);
	});

	function isStandingHighlighted(entry: TournamentStanding): boolean {
		if (!highlightedTarget) return false;
		if (entry.teamName?.toLowerCase() === highlightedTarget) return true;
		return entry.players.some(
			(p) =>
				p.username.toLowerCase() === highlightedTarget ||
				findMatchedAlias(p.uid, p.username, highlightedTarget!) !== null
		);
	}

	function isStaffHighlighted(username: string): boolean {
		return Boolean(highlightedTarget && username.toLowerCase() === highlightedTarget);
	}

	function isQualifierHighlighted(entry: { uid?: number; username: string }): boolean {
		if (!highlightedTarget) return false;
		return (
			entry.username.toLowerCase() === highlightedTarget ||
			findMatchedAlias(entry.uid, entry.username, highlightedTarget) !== null
		);
	}

	function scrollToHighlighted(): void {
		tick().then(() => {
			requestAnimationFrame(() => {
				requestAnimationFrame(() => {
					const el = document.querySelector('[data-highlight="true"]');
					if (el instanceof HTMLElement) {
						el.scrollIntoView({ behavior: 'smooth', block: 'center' });
					}
				});
			});
		});
	}

	afterNavigate(({ to }) => {
		if (to?.url.hash && highlightedTarget) {
			scrollToHighlighted();
		}
	});

	$effect(() => {
		if (highlightedTarget) scrollToHighlighted();
	});

	function podiumStyle(rank: number): { border: string; badge: string; label: string } {
		if (rank === 1) {
			return {
				border: 'border-amber-500/50 bg-amber-500/5',
				badge: 'bg-amber-500/20 text-amber-300',
				label: m.podium_first()
			};
		}
		if (rank === 2) {
			return {
				border: 'border-slate-400/40 bg-slate-400/5',
				badge: 'bg-slate-400/20 text-slate-200',
				label: m.podium_second()
			};
		}
		return {
			border: 'border-orange-500/40 bg-orange-500/5',
			badge: 'bg-orange-500/20 text-orange-300',
			label: m.podium_third()
		};
	}

	function standingLabel(s: CurrentStanding): string {
		if (s.current?.stillIn) return m.standings_still_in();
		return formatPlacement(s.current?.label ?? s.placement);
	}

	function standingBadgeClass(s: CurrentStanding): string {
		if (s.current?.stillIn) return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35';
		const rank = s.current?.place ?? s.placementRank ?? 999;
		if (rank === 1) return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
		if (rank === 2) return 'bg-slate-400/20 text-slate-200 border-slate-400/40';
		if (rank === 3) return 'bg-orange-500/20 text-orange-300 border-orange-500/40';
		if (rank <= 8) return 'bg-pink-500/15 text-pink-300 border-pink-500/30';
		return 'bg-[#1C1C1C] text-gray-300 border-[#3C3C3C]';
	}
	const seo = $derived(buildTournamentDetailSeo(tournament, data.origin, selectedMatch));
</script>

<Seo
	title={seo.title}
	description={seo.description}
	canonicalUrl={seo.canonicalUrl}
	image={seo.imageUrl}
	imageWidth={seo.imageWidth}
	imageHeight={seo.imageHeight}
	jsonLd={seo.jsonLd}
/>

{#snippet tabLink(tab: TournamentTab, label: string)}
	<a
		href={viewHref({ tab })}
		aria-current={activeTab === tab ? 'page' : undefined}
		data-sveltekit-reset="false"
		class="px-4 py-2 rounded-xl text-sm font-semibold transition-colors {activeTab === tab
			? 'bg-pink-600 text-white'
			: 'bg-[#2A2A2A] text-gray-300 hover:bg-[#343434]'}"
	>
		{label}
	</a>
{/snippet}

{#snippet qualifierViewLink(view: 'individual' | 'team', label: string)}
	<a
		href={viewHref({ tab: 'qualifiers', view: view === 'team' ? view : null })}
		aria-current={qualifierView === view ? 'true' : undefined}
		data-sveltekit-reset="false"
		class="px-2.5 py-1 rounded-md text-xs font-semibold transition-colors {qualifierView === view
			? 'bg-pink-600 text-white'
			: 'text-gray-400 hover:text-white'}"
	>
		{label}
	</a>
{/snippet}

<SearchBar />

<ContentLayout>
	<MatchDetailModal
		bind:dialog={matchDialog}
		match={selectedMatch}
		mappools={tournament.mappools ?? []}
		onclose={handleMatchModalClose}
	/>

	<div class="flex flex-col gap-6 py-6">
		<div>
			<a
				href={localHref('/tournaments')}
				class="inline-flex items-center gap-1.5 text-sm text-gray-400 hover:text-white transition-colors"
			>
				<ArrowLeftIcon size={15} />
				{m.tournament_back()}
			</a>
		</div>

		<TournamentBanner
			shortName={tournament.shortName}
			name={tournament.name}
			format={tournament.format}
			status={tournament.status}
			startDate={tournament.startDate}
			endDate={tournament.endDate}
			bannerUrl={tournament.bannerUrl}
			accentColor={tournament.accentColor}
			participantCount={countTournamentPlayers(tournament)}
			mappoolCount={totalMaps}
			matchCount={tournament.matches?.length ?? 0}
		>
			{#snippet actions()}
				{#each externalLinks as link (link.label)}
					<ExternalLink
						href={link.url}
						class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-black/55 hover:bg-black/80 text-white border border-white/20 backdrop-blur-xs flex items-center gap-1.5 transition-colors"
					>
						{link.label}
						<ExternalLinkIcon size={13} />
					</ExternalLink>
				{/each}
			{/snippet}
		</TournamentBanner>

		{#if tournament.category === 'unofficial' && !tournament.ranking?.length && tournament.description}
			<p class="text-sm text-gray-300 whitespace-pre-line">{tournament.description}</p>
		{/if}

		{#if tournament.rules}
			<section class="bg-[#2A2A2A] border border-[#3C3C3C] rounded-2xl overflow-hidden">
				<button
					type="button"
					onclick={() => (rulesOpen = !rulesOpen)}
					class="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-[#313138] transition-colors cursor-pointer"
				>
					<span class="flex items-center gap-2 text-sm font-bold text-white">
						<BookOpenIcon size={16} class="text-pink-400" />
						{m.rules_title()}
					</span>
					<ChevronDownIcon
						size={16}
						class="text-gray-400 transition-transform duration-200 {rulesOpen ? 'rotate-180' : ''}"
					/>
				</button>
				{#if rulesOpen}
					<div
						class="px-5 pb-4 pt-1 border-t border-[#36363E] grid grid-cols-1 tablet-sm:grid-cols-2 gap-4 text-xs"
					>
						{#if tournament.rules.format}
							<div>
								<p class="text-gray-400 uppercase font-semibold mb-1">{m.format()}</p>
								<p class="text-gray-200 whitespace-pre-line">{tournament.rules.format}</p>
							</div>
						{/if}
						{#if tournament.rules.elimination}
							<div>
								<p class="text-gray-400 uppercase font-semibold mb-1">{m.rules_elimination()}</p>
								<p class="text-gray-200 whitespace-pre-line">{tournament.rules.elimination}</p>
							</div>
						{/if}
						{#if tournament.rules.scoring}
							<div>
								<p class="text-gray-400 uppercase font-semibold mb-1">{m.rules_scoring()}</p>
								<p class="text-gray-200 whitespace-pre-line">{tournament.rules.scoring}</p>
							</div>
						{/if}
						{#if tournament.rules.winCondition}
							<div>
								<p class="text-gray-400 uppercase font-semibold mb-1">{m.rules_win_condition()}</p>
								<p class="text-gray-200 whitespace-pre-line">{tournament.rules.winCondition}</p>
							</div>
						{/if}
					</div>
				{/if}
			</section>
		{/if}

		{#if podium.length > 0}
			<section class="grid grid-cols-1 tablet-sm:grid-cols-3 gap-4">
				{#each podium as entry, idx (`podium-${idx}-${entry.placement}`)}
					{@const style = podiumStyle(entry.placementRank ?? idx + 1)}
					{@const countryInfo = resolveTeamCountryDisplay(
						entry.players,
						entry.countryCode,
						entry.country,
						tournament.format
					)}
					<div class="rounded-2xl border p-5 flex flex-col gap-3 {style.border}">
						<div class="flex items-center justify-between">
							<span class="px-2.5 py-1 rounded-lg text-xs font-bold {style.badge}">
								{style.label}
							</span>
							<MedalIcon size={18} class="text-white/80" />
						</div>

						<div class="flex items-center gap-3">
							<TeamAvatar
								players={entry.players}
								teamName={entry.teamName}
								size="md"
								highlight={idx === 0 && (entry.placementRank ?? 1) === 1}
							/>
							<div class="min-w-0">
								{#if entry.teamName}
									<p class="text-xs font-semibold text-gray-400 uppercase tracking-wide truncate">
										{entry.teamName}
									</p>
								{/if}
								<div class="flex flex-wrap items-center gap-x-2 gap-y-1">
									{#each countryInfo.codes as code (code)}
										<span
											class="fi fi-{code.toLowerCase()} rounded-xs shrink-0"
											title={countryInfo.tooltip}
										></span>
									{/each}
									{#each entry.players as p, idx (`${p.uid ?? 'nouid'}:${p.username}:${idx}`)}
										{#if p.uid}
											<a
												href={localHref(`/users/${p.uid}`)}
												class="text-lg font-bold text-white hover:text-pink-300 transition-colors truncate"
											>
												{p.username}
											</a>
										{:else}
											<span class="text-lg font-bold text-white truncate">{p.username}</span>
										{/if}
									{/each}
								</div>
								{#if countryInfo.label !== '—'}
									<p class="text-xs text-gray-400" title={countryInfo.tooltip}>
										{countryInfo.isMixed ? countryInfo.tooltip : countryInfo.label}
									</p>
								{/if}
							</div>
						</div>
					</div>
				{/each}
			</section>
		{/if}

		<nav
			aria-label={m.tournament_sections()}
			class="flex flex-wrap gap-2 border-b border-[#3C3C3C] pb-3"
		>
			{#if tournament.ranking?.length}
				{@render tabLink('ranking', m.tab_ranking({ count: tournament.ranking.length }))}
			{:else}
				{@render tabLink(
					'standings',
					tournament.standings.length
						? m.tab_standings({ count: tournament.standings.length })
						: m.tab_standings_unknown()
				)}
			{/if}
			{#if (tournament.matches?.length ?? 0) > 0}
				{@render tabLink('matches', m.tab_matches({ count: tournament.matches?.length ?? 0 }))}
			{/if}
			{#if (tournament.mappools?.length ?? 0) > 0}
				{@render tabLink('mappools', formatMappoolTab(tournament.mappools ?? []))}
			{/if}
			{#if hasIndvQualifiers || hasTeamQualifiers}
				{@render tabLink('qualifiers', m.tab_qualifiers({ count: activeQualifiers.length }))}
			{/if}
			{#if (tournament.staff?.length ?? 0) > 0}
				{@render tabLink('staff', m.tab_staff({ count: totalStaff }))}
			{/if}
		</nav>

		{#if activeTab === 'ranking'}
			<TournamentRanking
				ranking={tournament.ranking ?? []}
				participantCount={tournament.participantCount}
				summary={tournament.description}
				{uidAliases}
				{highlightedTarget}
			/>
		{:else if activeTab === 'standings'}
			<section class="bg-[#2A2A2A] border border-[#3C3C3C] rounded-2xl overflow-hidden">
				<div
					class="p-4 border-b border-[#383838] flex flex-col tablet-sm:flex-row tablet-sm:items-center justify-between gap-3"
				>
					<h2 class="text-lg font-bold text-white flex items-center gap-2">
						<TrophyIcon size={18} class="text-pink-400" />
						{hasCurrentStandings(tournament) ? m.standings_title_current() : m.standings_title()}
					</h2>
					<div class="relative w-full tablet-sm:w-72">
						<SearchIcon size={15} class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
						<input
							type="search"
							bind:value={standingsSearch}
							placeholder={m.standings_filter_placeholder()}
							aria-label={m.standings_filter_label()}
							class="w-full pl-8 pr-3 py-1.5 bg-[#1D1D1D] border border-[#3C3C3C] rounded-lg text-sm text-white placeholder-gray-400"
						/>
					</div>
				</div>

				{#if filteredStandings.length === 0}
					<div class="py-12 text-center text-gray-400 text-sm">
						{#if tournament.standings.length > 0}
							{m.standings_empty()}
						{:else if tournament.links.sheet}
							{m.standings_unavailable()}
						{:else}
							{m.standings_unknown()}
						{/if}
					</div>
				{:else}
					<div class="overflow-x-auto">
						<table class="w-full text-sm">
							<thead class="bg-[#1A1A1A] text-gray-400 border-b border-gray-700">
								<tr>
									<th
										class="px-3 py-2.5 tablet-sm:px-5 tablet-sm:py-3 text-left font-semibold w-px whitespace-nowrap"
									>
										<button
											type="button"
											onclick={() => toggleStandingsSort('placement')}
											class="inline-flex items-center gap-1 hover:text-white cursor-pointer"
										>
											<span>{m.standings_placement()}</span>
											{#if standingsSortCol === 'placement'}
												{#if standingsSortDir === 'asc'}
													<ArrowUpIcon size={13} class="text-pink-400" />
												{:else}
													<ArrowDownIcon size={13} class="text-pink-400" />
												{/if}
											{:else}
												<ArrowUpDownIcon size={13} class="opacity-40" />
											{/if}
										</button>
									</th>
									<th
										class="px-3 py-2.5 tablet-sm:px-5 tablet-sm:py-3 text-left font-semibold w-full"
									>
										<button
											type="button"
											onclick={() => toggleStandingsSort('name')}
											class="inline-flex items-center gap-1 hover:text-white cursor-pointer"
										>
											<span>{getStandingsEntityLabel(tournament.format)}</span>
											{#if standingsSortCol === 'name'}
												{#if standingsSortDir === 'asc'}
													<ArrowUpIcon size={13} class="text-pink-400" />
												{:else}
													<ArrowDownIcon size={13} class="text-pink-400" />
												{/if}
											{:else}
												<ArrowUpDownIcon size={13} class="opacity-40" />
											{/if}
										</button>
									</th>
									<th
										class="px-3 py-2.5 tablet-sm:px-5 tablet-sm:py-3 text-left font-semibold w-px whitespace-nowrap"
									>
										<button
											type="button"
											onclick={() => toggleStandingsSort('country')}
											class="inline-flex items-center gap-1 hover:text-white cursor-pointer"
										>
											<span>{m.country()}</span>
											{#if standingsSortCol === 'country'}
												{#if standingsSortDir === 'asc'}
													<ArrowUpIcon size={13} class="text-pink-400" />
												{:else}
													<ArrowDownIcon size={13} class="text-pink-400" />
												{/if}
											{:else}
												<ArrowUpDownIcon size={13} class="opacity-40" />
											{/if}
										</button>
									</th>
									<th
										class="px-3 py-2.5 tablet-sm:px-5 tablet-sm:py-3 text-right font-semibold w-px whitespace-nowrap"
									>
										<button
											type="button"
											onclick={() => toggleStandingsSort('seed')}
											class="inline-flex items-center justify-end gap-1 ml-auto hover:text-white cursor-pointer"
										>
											<span>{m.standings_seed_rank()}</span>
											{#if standingsSortCol === 'seed'}
												{#if standingsSortDir === 'asc'}
													<ArrowUpIcon size={13} class="text-pink-400" />
												{:else}
													<ArrowDownIcon size={13} class="text-pink-400" />
												{/if}
											{:else}
												<ArrowUpDownIcon size={13} class="opacity-40" />
											{/if}
										</button>
									</th>
								</tr>
							</thead>
							<tbody>
								{#each filteredStandings as entry, i (`standing-${i}-${entry.placement}`)}
									{@const countryInfo = resolveTeamCountryDisplay(
										entry.players,
										entry.countryCode,
										entry.country,
										tournament.format
									)}
									{@const highlighted = isStandingHighlighted(entry)}
									<tr
										data-highlight={highlighted ? 'true' : undefined}
										class="border-b border-gray-800 transition-colors {highlighted
											? 'bg-pink-500/15 ring-1 ring-inset ring-pink-400/70'
											: 'hover:bg-[#333333]'}"
									>
										<td class="px-3 py-2.5 tablet-sm:px-5 tablet-sm:py-3 w-px whitespace-nowrap">
											<span
												class="px-2.5 py-0.5 rounded-md text-xs font-bold border {standingBadgeClass(
													entry
												)}"
											>
												{standingLabel(entry)}
											</span>
										</td>
										<td class="px-3 py-2.5 tablet-sm:px-5 tablet-sm:py-3 w-full">
											<div class="flex items-center gap-3">
												{#if entry.players.length > 1}
													<TeamAvatar players={entry.players} teamName={entry.teamName} size="md" />
												{/if}
												<div class="min-w-0">
													{#if entry.teamName}
														<p class="text-xs font-semibold text-pink-300 mb-0.5">
															{entry.teamName}
														</p>
													{/if}
													<div class="flex flex-wrap items-center gap-3">
														{#each entry.players as p, idx (`${p.uid ?? 'nouid'}:${p.username}:${idx}`)}
															{@const matchedAlias = findMatchedAlias(
																p.uid,
																p.username,
																standingsSearch.trim().toLowerCase() || highlightedTarget || ''
															)}
															<span class="inline-flex items-center gap-1.5">
																{#if p.uid}
																	<a
																		href={localHref(`/users/${p.uid}`)}
																		class="text-white font-medium hover:text-pink-300 hover:underline flex items-center gap-1.5"
																	>
																		{#if entry.players.length === 1}
																			<TeamAvatar players={[p]} size="sm" />
																		{/if}
																		<span>{p.username}</span>
																	</a>
																{:else}
																	<span class="text-white font-medium">{p.username}</span>
																{/if}
																{#if matchedAlias}
																	<span class="text-[11px] text-gray-400 font-normal">
																		{m.also_known_as({ name: matchedAlias })}
																	</span>
																{/if}
															</span>
														{/each}
													</div>
												</div>
											</div>
										</td>
										<td
											class="px-3 py-2.5 tablet-sm:px-5 tablet-sm:py-3 text-gray-300 w-px whitespace-nowrap"
											title={countryInfo.tooltip}
										>
											{#if countryInfo.codes.length > 0}
												<span class="inline-flex items-center gap-1.5">
													<span class="inline-flex items-center gap-1 shrink-0">
														{#each countryInfo.codes as code (code)}
															<span class="fi fi-{code.toLowerCase()} rounded-xs"></span>
														{/each}
													</span>
													<span>{countryInfo.label}</span>
												</span>
											{:else}
												<span>{countryInfo.label}</span>
											{/if}
										</td>
										<td
											class="px-3 py-2.5 tablet-sm:px-5 tablet-sm:py-3 text-right text-gray-400 w-px whitespace-nowrap"
										>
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
		{:else if activeTab === 'matches'}
			<TournamentBracket
				matches={tournament.matches ?? []}
				{uidAliases}
				viewMode={view.matchesView}
				round={view.round}
				bracketHref={viewHref({ tab: 'matches' })}
				listHref={viewHref({ tab: 'matches', view: 'list' })}
				onSelectMatch={openMatch}
				onRoundChange={handleBracketRoundChange}
			/>
		{:else if activeTab === 'mappools'}
			<TournamentMappools
				mappools={tournament.mappools ?? []}
				round={view.round}
				roundHref={(round) => viewHref({ tab: 'mappools', round })}
				{highlightedTarget}
			/>
		{:else if activeTab === 'qualifiers'}
			<section class="bg-[#2A2A2A] border border-[#3C3C3C] rounded-2xl overflow-hidden">
				<div
					class="p-4 border-b border-[#383838] flex flex-col tablet-sm:flex-row tablet-sm:items-center justify-between gap-3"
				>
					<div class="flex flex-wrap items-center gap-3">
						<h2 class="text-lg font-bold text-white">{m.qualifiers_title()}</h2>
						{#if hasIndvQualifiers && hasTeamQualifiers}
							<div
								class="flex items-center gap-1 bg-[#1D1D1D] border border-[#353535] rounded-lg p-0.5"
							>
								{@render qualifierViewLink(
									'individual',
									m.qualifiers_individual({ count: tournament.qualifiers?.length ?? 0 })
								)}
								{@render qualifierViewLink(
									'team',
									m.qualifiers_team({ count: tournament.teamQualifiers?.length ?? 0 })
								)}
							</div>
						{/if}
					</div>
					<div class="relative w-full tablet-sm:w-72">
						<SearchIcon size={15} class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
						<input
							type="search"
							bind:value={qualifiersSearch}
							placeholder={m.qualifiers_filter_placeholder()}
							aria-label={m.qualifiers_filter_label()}
							class="w-full pl-8 pr-3 py-1.5 bg-[#1D1D1D] border border-[#3C3C3C] rounded-lg text-sm text-white placeholder-gray-400"
						/>
					</div>
				</div>
				<div class="overflow-x-auto">
					<table class="w-full text-sm">
						<thead class="bg-[#1A1A1A] text-gray-400 border-b border-gray-700">
							<tr>
								<th class="px-4 py-3 text-left font-semibold">
									<button
										type="button"
										onclick={() => toggleQualSort('seed')}
										class="inline-flex items-center gap-1 hover:text-white cursor-pointer"
									>
										<span>{m.qualifiers_seed()}</span>
										{#if qualSortKey === 'seed'}
											{#if qualSortDir === 'asc'}
												<ArrowUpIcon size={13} class="text-pink-400" />
											{:else}
												<ArrowDownIcon size={13} class="text-pink-400" />
											{/if}
										{:else}
											<ArrowUpDownIcon size={13} class="opacity-40" />
										{/if}
									</button>
								</th>
								<th class="px-4 py-3 text-left font-semibold">
									{qualifierView === 'team' ? m.team() : m.player()}
								</th>
								<th class="px-4 py-3 text-right font-semibold">
									<button
										type="button"
										onclick={() => toggleQualSort('total')}
										class="inline-flex items-center justify-end gap-1 ml-auto hover:text-white cursor-pointer"
									>
										<span>{m.qualifiers_total()}</span>
										{#if qualSortKey === 'total'}
											{#if qualSortDir === 'asc'}
												<ArrowUpIcon size={13} class="text-pink-400" />
											{:else}
												<ArrowDownIcon size={13} class="text-pink-400" />
											{/if}
										{:else}
											<ArrowUpDownIcon size={13} class="opacity-40" />
										{/if}
									</button>
								</th>
								{#each qualifierSlots as slot (slot)}
									{@const sKey = `slot:${slot}`}
									<th class="px-3 py-3 text-right font-semibold text-xs">
										<button
											type="button"
											onclick={() => toggleQualSort(sKey)}
											class="inline-flex items-center justify-end gap-1 ml-auto hover:text-white cursor-pointer"
										>
											<span>{slot}</span>
											{#if qualSortKey === sKey}
												{#if qualSortDir === 'asc'}
													<ArrowUpIcon size={12} class="text-pink-400" />
												{:else}
													<ArrowDownIcon size={12} class="text-pink-400" />
												{/if}
											{:else}
												<ArrowUpDownIcon size={12} class="opacity-40" />
											{/if}
										</button>
									</th>
								{/each}
							</tr>
						</thead>
						<tbody>
							{#each filteredQualifiers as q (q.rank + q.username)}
								{@const matchedQualAlias = findMatchedAlias(
									q.uid,
									q.username,
									qualifiersSearch.trim().toLowerCase() || highlightedTarget || ''
								)}
								{@const qualHighlighted = isQualifierHighlighted(q)}
								<tr
									data-highlight={qualHighlighted ? 'true' : undefined}
									class="border-b border-gray-800 transition-colors {qualHighlighted
										? 'bg-pink-500/15 ring-1 ring-inset ring-pink-400/70'
										: 'hover:bg-[#333333]'}"
								>
									<td class="px-4 py-2.5 font-bold text-pink-300 whitespace-nowrap">
										#{q.rank}
										{#if q.group}
											<span
												class="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-[#1B1B1B] text-gray-300"
											>
												{q.group}
											</span>
										{/if}
									</td>
									<td class="px-4 py-2.5 whitespace-nowrap">
										<span class="inline-flex items-center gap-2">
											{#if q.countryCode}
												<span class="fi fi-{q.countryCode.toLowerCase()} rounded-xs"></span>
											{/if}
											{#if q.uid}
												<a
													href={localHref(`/users/${q.uid}`)}
													class="text-white font-medium hover:text-pink-300"
												>
													{q.username}
												</a>
											{:else}
												<span class="text-white font-medium">{q.username}</span>
											{/if}
											{#if matchedQualAlias}
												<span class="text-[11px] text-gray-400 font-normal">
													{m.also_known_as({ name: matchedQualAlias })}
												</span>
											{/if}
										</span>
									</td>
									<td class="px-4 py-2.5 text-right font-semibold text-gray-200 whitespace-nowrap">
										{q.totalScore ? formatNumber(q.totalScore) : q.zSum ? q.zSum.toFixed(2) : '—'}
									</td>
									{#each qualifierSlots as slot (slot)}
										{@const ms = q.mapScores?.[slot]}
										<td class="px-3 py-2.5 text-right text-xs whitespace-nowrap">
											{#if ms?.score}
												<span
													class={ms.rank === 1
														? 'text-amber-300 font-bold'
														: ms.rank === 2
															? 'text-slate-200 font-semibold'
															: ms.rank === 3
																? 'text-orange-300 font-semibold'
																: 'text-gray-300'}
												>
													{formatNumber(ms.score)}
												</span>
												{#if ms.rank}
													<span
														class="ml-1 {ms.rank === 1
															? 'text-amber-400 font-bold'
															: ms.rank === 2
																? 'text-slate-300'
																: ms.rank === 3
																	? 'text-orange-400'
																	: 'text-gray-500'}"
													>
														(#{ms.rank})
													</span>
												{/if}
											{:else}
												<span class="text-gray-500">—</span>
											{/if}
										</td>
									{/each}
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</section>
		{:else if activeTab === 'staff'}
			<section class="grid grid-cols-1 tablet-sm:grid-cols-2 gap-4">
				{#each tournament.staff ?? [] as group (group.role)}
					<div class="bg-[#2A2A2A] border border-[#3C3C3C] rounded-2xl p-4">
						<h3 class="text-sm font-bold text-purple-300 flex items-center gap-1.5 mb-2.5">
							<ShieldIcon size={14} />
							{formatStaffRole(group.role)}
						</h3>
						<div class="flex flex-wrap gap-2">
							{#each group.players as p, idx (`${p.uid ?? 'nouid'}:${p.username}:${idx}`)}
								{@const staffHit = isStaffHighlighted(p.username)}
								{#if p.uid}
									<a
										href={localHref(`/users/${p.uid}`)}
										data-highlight={staffHit ? 'true' : undefined}
										class="px-2.5 py-1 rounded-lg text-xs font-medium text-white inline-flex items-center gap-1.5 transition-colors {staffHit
											? 'bg-pink-500/25 ring-2 ring-pink-400'
											: 'bg-[#1C1C1C] hover:bg-[#333333]'}"
									>
										{#if p.countryCode}
											<span class="fi fi-{p.countryCode.toLowerCase()} rounded-xs"></span>
										{/if}
										{p.username}
									</a>
								{:else}
									<span
										data-highlight={staffHit ? 'true' : undefined}
										class="px-2.5 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 {staffHit
											? 'bg-pink-500/25 ring-2 ring-pink-400 text-white'
											: 'bg-[#1C1C1C] text-gray-300'}"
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
	</div>
</ContentLayout>

<Footer />
