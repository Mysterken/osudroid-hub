<script lang="ts">
	import SearchBar from '#lib/components/ui/SearchBar.svelte';
	import ExternalLink from '#lib/components/ui/ExternalLink.svelte';
	import ContentLayout from '#lib/components/layouts/ContentLayout.svelte';
	import Footer from '#lib/components/layouts/Footer.svelte';
	import TournamentBanner from '#lib/components/tournaments/TournamentBanner.svelte';
	import TournamentBracket from '#lib/components/tournaments/TournamentBracket.svelte';
	import TournamentMappools from '#lib/components/tournaments/TournamentMappools.svelte';
	import MatchDetailModal from '#lib/components/tournaments/MatchDetailModal.svelte';
	import TeamAvatar from '#lib/components/tournaments/TeamAvatar.svelte';
	import { page } from '$app/state';
	import { afterNavigate, replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { buildTournamentDetailSeo } from '#lib/utils/tournamentSeo.ts';
	import {
		getStandingsEntityLabel,
		resolveTeamCountryDisplay
	} from '#lib/utils/tournamentFlags.ts';
	import { tick } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import type { PageData } from './$types';
	import type { Tournament, TournamentMatch, TournamentStanding } from '#lib/models/tournament.ts';
	import {
		ArrowDownIcon,
		ArrowLeftIcon,
		ArrowUpDownIcon,
		ArrowUpIcon,
		BookOpenIcon,
		ChevronDownIcon,
		CircleAlertIcon,
		ExternalLinkIcon,
		LoaderCircleIcon,
		MedalIcon,
		SearchIcon,
		ShieldIcon,
		TrophyIcon
	} from '@lucide/svelte';

	type TabId = 'standings' | 'matches' | 'mappools' | 'qualifiers' | 'staff';
	type StandingSortCol = 'placement' | 'name' | 'country' | 'seed';

	let { data }: { data: PageData } = $props();

	const slug = $derived(page.params.slug ?? '');

	let isLoading = $state(false);
	let errorMessage = $state<string | null>(null);
	let clientTournament = $state<Tournament | null>(null);
	const tournament = $derived(
		clientTournament?.slug === slug
			? clientTournament
			: data.tournament?.slug === slug
				? data.tournament
				: null
	);
	const uidAliases = $derived(data.uidAliases ?? {});

	function findMatchedAlias(
		uid: number | undefined,
		username: string,
		normalizedQuery: string
	): string | null {
		if (!normalizedQuery || !uid || username.toLowerCase().includes(normalizedQuery)) return null;
		return uidAliases[uid]?.find((alias) => alias.toLowerCase().includes(normalizedQuery)) ?? null;
	}
	let activeTab = $state<TabId>('standings');
	let standingsSearch = $state('');
	let standingsSortCol = $state<StandingSortCol>('placement');
	let standingsSortDir = $state<'asc' | 'desc'>('asc');

	let qualifiersSearch = $state('');
	let qualifierView = $state<'individual' | 'team'>('individual');
	let qualSortKey = $state<string>('seed');
	let qualSortDir = $state<'asc' | 'desc'>('asc');

	let rulesOpen = $state(false);
	let highlightedTarget = $state<string | null>(null);

	let selectedMatch = $state<TournamentMatch | null>(null);
	let matchDialog: HTMLDialogElement | undefined = $state();

	$effect(() => {
		void slug;
		qualifierView = 'individual';
		qualSortKey = 'seed';
		qualSortDir = 'asc';
		standingsSortCol = 'placement';
		standingsSortDir = 'asc';
	});

	function syncMatchUrl(matchId?: string) {
		if (typeof window === 'undefined' || !slug) return;
		const nextUrl = new URL(page.url.href);
		if (matchId) {
			if (nextUrl.searchParams.get('match') === matchId) return;
			nextUrl.searchParams.set('match', matchId);
		} else {
			if (!nextUrl.searchParams.has('match')) return;
			nextUrl.searchParams.delete('match');
		}
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		replaceState(nextUrl, page.state);
	}

	function openMatchModal(match: TournamentMatch, updateUrl = true) {
		selectedMatch = match;
		if (matchDialog && !matchDialog.open) {
			matchDialog.showModal();
		}
		if (updateUrl && match.id) {
			syncMatchUrl(match.id);
		}
	}

	function handleMatchModalClose() {
		selectedMatch = null;
		syncMatchUrl();
	}

	$effect(() => {
		if (typeof document === 'undefined' || !tournament) return;
		const matchParam = page.url.searchParams.get('match')?.trim();
		if (!matchParam) return;
		const found = (tournament.matches ?? []).find(
			(m) => m.id?.toLowerCase() === matchParam.toLowerCase()
		);
		if (!found) return;
		activeTab = 'matches';
		selectedMatch = found;
		if (matchDialog && !matchDialog.open) {
			tick().then(() => {
				if (matchDialog && !matchDialog.open) matchDialog.showModal();
			});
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
		(tournament?.standings ?? [])
			.filter((s) => (s.placementRank ?? 999) <= 3)
			.sort((a, b) => (a.placementRank ?? 999) - (b.placementRank ?? 999))
			.slice(0, 3)
	);

	let filteredStandings = $derived.by(() => {
		const list = tournament?.standings ?? [];
		const q = standingsSearch.trim().toLowerCase();
		const filtered = q
			? list.filter(
					(s) =>
						s.placement.toLowerCase().includes(q) ||
						(s.teamName?.toLowerCase().includes(q) ?? false) ||
						(s.country?.toLowerCase().includes(q) ?? false) ||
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
					tournament?.format
				).label.toLowerCase();
				const cB = resolveTeamCountryDisplay(
					b.players,
					b.countryCode,
					b.country,
					tournament?.format
				).label.toLowerCase();
				cmp = cA.localeCompare(cB);
			} else if (standingsSortCol === 'seed') {
				const sA = parseSeedNumber(a.seed);
				const sB = parseSeedNumber(b.seed);
				const rA = a.players[0]?.rank ?? Number.MAX_SAFE_INTEGER;
				const rB = b.players[0]?.rank ?? Number.MAX_SAFE_INTEGER;
				cmp = sA !== sB ? sA - sB : rA - rB;
			} else {
				cmp = (a.placementRank ?? 999) - (b.placementRank ?? 999);
			}
			return standingsSortDir === 'asc' ? cmp : -cmp;
		});

		return filtered;
	});

	const hasIndvQualifiers = $derived((tournament?.qualifiers?.length ?? 0) > 0);
	const hasTeamQualifiers = $derived((tournament?.teamQualifiers?.length ?? 0) > 0);

	const activeQualifiers = $derived.by(() => {
		if (qualifierView === 'team' && hasTeamQualifiers) {
			return tournament?.teamQualifiers ?? [];
		}
		if (hasIndvQualifiers) {
			return tournament?.qualifiers ?? [];
		}
		return tournament?.teamQualifiers ?? [];
	});

	let filteredQualifiers = $derived.by(() => {
		const list = activeQualifiers;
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
				cmp = a.rank - b.rank;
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
		(tournament?.mappools ?? []).reduce((sum, round) => sum + round.maps.length, 0)
	);

	let totalStaff = $derived(
		(tournament?.staff ?? []).reduce((sum, group) => sum + group.players.length, 0)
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

		if (data.tournament?.slug === targetSlug) {
			isLoading = false;
			errorMessage = null;
			return;
		}

		let cancelled = false;
		isLoading = true;
		errorMessage = null;
		clientTournament = null;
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
			.then((loaded) => {
				if (!cancelled) clientTournament = loaded;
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

	const HASH_TAB_MAP: Record<string, TabId> = {
		staff: 'staff',
		standings: 'standings',
		player: 'standings',
		matches: 'matches',
		mappools: 'mappools',
		qualifiers: 'qualifiers'
	};

	function parseHashFragment(rawHash: string): { key: string; val: string } {
		const eqIdx = rawHash.indexOf('=');
		if (eqIdx === -1) return { key: rawHash.toLowerCase(), val: '' };
		return {
			key: rawHash.slice(0, eqIdx).toLowerCase(),
			val: decodeURIComponent(rawHash.slice(eqIdx + 1)).trim()
		};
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

	function applyHashNavigation(key: string, val: string): void {
		if (key === 'match' && val) {
			activeTab = 'matches';
			highlightedTarget = null;
			const found = (tournament?.matches ?? []).find(
				(m) => m.id?.toLowerCase() === val.toLowerCase()
			);
			if (found) tick().then(() => openMatchModal(found));
			return;
		}

		const mappedTab = HASH_TAB_MAP[key];
		if (mappedTab) {
			activeTab = mappedTab;
			const supportsHighlight =
				key === 'staff' ||
				key === 'standings' ||
				key === 'player' ||
				key === 'qualifiers' ||
				key === 'mappools';
			highlightedTarget = supportsHighlight && val ? val.toLowerCase() : null;
		}

		if (val) scrollToHighlighted();
	}

	afterNavigate(({ to }) => {
		if (to?.url.hash && highlightedTarget) {
			scrollToHighlighted();
		}
	});

	$effect(() => {
		if (typeof document === 'undefined' || !tournament) return;
		const rawHash = page.url.hash.replace(/^#/, '');
		if (!rawHash) {
			highlightedTarget = null;
			return;
		}
		const { key, val } = parseHashFragment(rawHash);
		applyHashNavigation(key, val);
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
	const seoMatch = $derived(selectedMatch ?? data.initialMatch ?? null);
	const seo = $derived(
		tournament
			? buildTournamentDetailSeo(tournament, data.origin ?? page.url.origin, seoMatch)
			: null
	);
</script>

<svelte:head>
	{#if seo}
		<title>{seo.title}</title>
		<meta name="description" content={seo.description} />
		<link rel="canonical" href={seo.canonicalUrl} />
		<meta property="og:type" content="website" />
		<meta property="og:site_name" content="osu!droid Hub" />
		<meta property="og:title" content={seo.title} />
		<meta property="og:description" content={seo.description} />
		<meta property="og:url" content={seo.canonicalUrl} />
		{#if seo.imageUrl}
			<meta property="og:image" content={seo.imageUrl} />
			{#if seo.imageWidth && seo.imageHeight}
				<meta property="og:image:width" content={String(seo.imageWidth)} />
				<meta property="og:image:height" content={String(seo.imageHeight)} />
			{/if}
			<meta name="twitter:image" content={seo.imageUrl} />
		{/if}
		<meta name="twitter:card" content={seo.twitterCard} />
		<meta name="twitter:title" content={seo.title} />
		<meta name="twitter:description" content={seo.description} />
		<svelte:element this={'script'} type="application/ld+json">{seo.jsonLd}</svelte:element>
	{:else}
		<title>Tournament - osu!droid Hub</title>
	{/if}
</svelte:head>

<SearchBar />

<ContentLayout>
	<MatchDetailModal
		bind:dialog={matchDialog}
		match={selectedMatch}
		mappools={tournament?.mappools ?? []}
		onclose={handleMatchModalClose}
	/>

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
			<TournamentBanner
				shortName={tournament.shortName}
				name={tournament.name}
				format={tournament.format}
				status={tournament.status}
				startDate={tournament.startDate}
				endDate={tournament.endDate}
				bannerUrl={tournament.bannerUrl}
				accentColor={tournament.accentColor}
				participantCount={tournament.standings.length}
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

			{#if tournament.rules}
				<section class="bg-[#2A2A2A] border border-[#3C3C3C] rounded-2xl overflow-hidden">
					<button
						type="button"
						onclick={() => (rulesOpen = !rulesOpen)}
						class="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-[#313138] transition-colors cursor-pointer"
					>
						<span class="flex items-center gap-2 text-sm font-bold text-white">
							<BookOpenIcon size={16} class="text-pink-400" />
							Format, Scoring & Rules
						</span>
						<ChevronDownIcon
							size={16}
							class="text-gray-400 transition-transform duration-200 {rulesOpen
								? 'rotate-180'
								: ''}"
						/>
					</button>
					{#if rulesOpen}
						<div
							class="px-5 pb-4 pt-1 border-t border-[#36363E] grid grid-cols-1 tablet-sm:grid-cols-2 gap-4 text-xs"
						>
							{#if tournament.rules.format}
								<div>
									<p class="text-gray-400 uppercase font-semibold mb-1">Format</p>
									<p class="text-gray-200 whitespace-pre-line">{tournament.rules.format}</p>
								</div>
							{/if}
							{#if tournament.rules.elimination}
								<div>
									<p class="text-gray-400 uppercase font-semibold mb-1">Elimination</p>
									<p class="text-gray-200 whitespace-pre-line">{tournament.rules.elimination}</p>
								</div>
							{/if}
							{#if tournament.rules.scoring}
								<div>
									<p class="text-gray-400 uppercase font-semibold mb-1">Scoring</p>
									<p class="text-gray-200 whitespace-pre-line">{tournament.rules.scoring}</p>
								</div>
							{/if}
							{#if tournament.rules.winCondition}
								<div>
									<p class="text-gray-400 uppercase font-semibold mb-1">Win Conditions</p>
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
									highlight={idx === 0}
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
				{#if (tournament.matches?.length ?? 0) > 0}
					<button
						type="button"
						onclick={() => (activeTab = 'matches')}
						class="px-4 py-2 rounded-xl text-sm font-semibold transition-colors {activeTab ===
						'matches'
							? 'bg-pink-600 text-white'
							: 'bg-[#2A2A2A] text-gray-300 hover:bg-[#343434]'}"
					>
						Bracket & Matches ({tournament.matches?.length ?? 0})
					</button>
				{/if}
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
				{#if hasIndvQualifiers || hasTeamQualifiers}
					<button
						type="button"
						onclick={() => (activeTab = 'qualifiers')}
						class="px-4 py-2 rounded-xl text-sm font-semibold transition-colors {activeTab ===
						'qualifiers'
							? 'bg-pink-600 text-white'
							: 'bg-[#2A2A2A] text-gray-300 hover:bg-[#343434]'}"
					>
						Qualifiers ({activeQualifiers.length})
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
						Staff ({totalStaff})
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
										<th
											class="px-3 py-2.5 tablet-sm:px-5 tablet-sm:py-3 text-left font-semibold w-px whitespace-nowrap"
										>
											<button
												type="button"
												onclick={() => toggleStandingsSort('placement')}
												class="inline-flex items-center gap-1 hover:text-white cursor-pointer"
											>
												<span>Placement</span>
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
												<span>Country</span>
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
												<span>Seed / Rank</span>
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
													{entry.placement}
												</span>
											</td>
											<td class="px-3 py-2.5 tablet-sm:px-5 tablet-sm:py-3 w-full">
												<div class="flex items-center gap-3">
													{#if entry.players.length > 1}
														<TeamAvatar
															players={entry.players}
															teamName={entry.teamName}
															size="md"
														/>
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
																			href={resolve(`users/${p.uid}`)}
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
																			aka {matchedAlias}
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
					onSelectMatch={openMatchModal}
				/>
			{:else if activeTab === 'mappools'}
				<TournamentMappools mappools={tournament.mappools ?? []} {highlightedTarget} />
			{:else if activeTab === 'qualifiers'}
				<section class="bg-[#2A2A2A] border border-[#3C3C3C] rounded-2xl overflow-hidden">
					<div
						class="p-4 border-b border-[#383838] flex flex-col tablet-sm:flex-row tablet-sm:items-center justify-between gap-3"
					>
						<div class="flex flex-wrap items-center gap-3">
							<h2 class="text-lg font-bold text-white">Qualifiers Results</h2>
							{#if hasIndvQualifiers && hasTeamQualifiers}
								<div
									class="flex items-center gap-1 bg-[#1D1D1D] border border-[#353535] rounded-lg p-0.5"
								>
									<button
										type="button"
										onclick={() => (qualifierView = 'individual')}
										class="px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer {qualifierView ===
										'individual'
											? 'bg-pink-600 text-white'
											: 'text-gray-400 hover:text-white'}"
									>
										Individual ({tournament.qualifiers?.length ?? 0})
									</button>
									<button
										type="button"
										onclick={() => (qualifierView = 'team')}
										class="px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer {qualifierView ===
										'team'
											? 'bg-pink-600 text-white'
											: 'text-gray-400 hover:text-white'}"
									>
										Team ({tournament.teamQualifiers?.length ?? 0})
									</button>
								</div>
							{/if}
						</div>
						<div class="relative w-full tablet-sm:w-72">
							<SearchIcon
								size={15}
								class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
							/>
							<input
								type="search"
								bind:value={qualifiersSearch}
								placeholder="Filter qualifier players..."
								class="w-full pl-8 pr-3 py-1.5 bg-[#1D1D1D] border border-[#3C3C3C] rounded-lg text-sm text-white placeholder-gray-400 focus:outline-none focus:border-pink-500"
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
											<span>Seed</span>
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
										{qualifierView === 'team' ? 'Team' : 'Player'}
									</th>
									<th class="px-4 py-3 text-right font-semibold">
										<button
											type="button"
											onclick={() => toggleQualSort('total')}
											class="inline-flex items-center justify-end gap-1 ml-auto hover:text-white cursor-pointer"
										>
											<span>Total / Score</span>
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
														href={resolve(`users/${q.uid}`)}
														class="text-white font-medium hover:text-pink-300"
													>
														{q.username}
													</a>
												{:else}
													<span class="text-white font-medium">{q.username}</span>
												{/if}
												{#if matchedQualAlias}
													<span class="text-[11px] text-gray-400 font-normal">
														aka {matchedQualAlias}
													</span>
												{/if}
											</span>
										</td>
										<td
											class="px-4 py-2.5 text-right font-semibold text-gray-200 whitespace-nowrap"
										>
											{q.totalScore
												? q.totalScore.toLocaleString()
												: q.zSum
													? q.zSum.toFixed(2)
													: '—'}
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
														{ms.score.toLocaleString()}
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
								{group.role}
							</h3>
							<div class="flex flex-wrap gap-2">
								{#each group.players as p, idx (`${p.uid ?? 'nouid'}:${p.username}:${idx}`)}
									{@const staffHit = isStaffHighlighted(p.username)}
									{#if p.uid}
										<a
											href={resolve(`users/${p.uid}`)}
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
		{/if}
	</div>
</ContentLayout>

<Footer />
