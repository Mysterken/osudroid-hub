<script lang="ts">
	import { page } from '$app/state';
	import { afterNavigate, goto } from '$app/navigation';
	import ContentLayout from '#lib/components/layouts/ContentLayout.svelte';
	import Seo from '#lib/components/layouts/Seo.svelte';
	import MatchDetailModal from '#lib/components/tournaments/MatchDetailModal.svelte';
	import TournamentBracket from '#lib/components/tournaments/TournamentBracket.svelte';
	import TournamentHeader from '#lib/components/tournaments/TournamentHeader.svelte';
	import TournamentMappools from '#lib/components/tournaments/TournamentMappools.svelte';
	import TournamentPodium from '#lib/components/tournaments/TournamentPodium.svelte';
	import TournamentQualifiers from '#lib/components/tournaments/TournamentQualifiers.svelte';
	import TournamentRanking from '#lib/components/tournaments/TournamentRanking.svelte';
	import TournamentStaff from '#lib/components/tournaments/TournamentStaff.svelte';
	import TournamentStandings from '#lib/components/tournaments/TournamentStandings.svelte';
	import type { TournamentMatch } from '#lib/models/tournament.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { currentRound } from '#lib/utils/homeTournaments.ts';
	import { buildTournamentDetailSeo } from '#lib/utils/tournamentSeo.ts';
	import {
		buildTournamentSearch,
		parseTournamentUrl,
		type TournamentTab
	} from '#lib/utils/tournamentUrl.ts';
	import { onMount, tick } from 'svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const tournament = $derived(data.tournament);
	const uidAliases = $derived(data.uidAliases);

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
	const highlightedTarget = $derived(view.highlight);

	function viewHref(params: Parameters<typeof buildTournamentSearch>[1]): string {
		// The current path, not resolve(), so localized paths such as /fr/... stay as they are
		return `${page.url.pathname}${buildTournamentSearch(page.url.searchParams, params)}`;
	}

	let matchDialog: HTMLDialogElement | undefined = $state();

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

	const podium = $derived(
		tournament.standings
			.filter((s) => (s.placementRank ?? 999) <= 3)
			.sort((a, b) => (a.placementRank ?? 999) - (b.placementRank ?? 999))
			.slice(0, 3)
	);

	const qualifiers = $derived(tournament.qualifiers ?? []);
	const teamQualifiers = $derived(tournament.teamQualifiers ?? []);

	const tabs = $derived(
		(
			[
				tournament.ranking?.length
					? { tab: 'ranking', label: m.tab_ranking() }
					: { tab: 'standings', label: m.tab_standings() },
				tournament.matches.length && { tab: 'matches', label: m.tab_matches() },
				tournament.mappools.length && { tab: 'mappools', label: m.tab_mappools() },
				(qualifiers.length || teamQualifiers.length) && {
					tab: 'qualifiers',
					label: m.qualifiers()
				},
				tournament.staff.length && { tab: 'staff', label: m.tab_staff() }
			] satisfies ({ tab: TournamentTab; label: string } | 0)[]
		).filter((entry) => entry !== 0)
	);

	function scrollToHighlighted(): void {
		tick().then(() => {
			requestAnimationFrame(() => {
				requestAnimationFrame(() => {
					// The qualifiers have a row for phones and one for wider screens
					[...document.querySelectorAll('[data-highlight="true"]')]
						.find((el) => el.checkVisibility())
						?.scrollIntoView({ behavior: 'smooth', block: 'center' });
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

<ContentLayout>
	<MatchDetailModal
		bind:dialog={matchDialog}
		match={selectedMatch}
		mappools={tournament.mappools}
		onclose={handleMatchModalClose}
	/>

	<div class="flex flex-col gap-2.5 tablet-sm:gap-5">
		<TournamentHeader {tournament} />

		{#if tournament.category === 'unofficial' && !tournament.ranking?.length && tournament.description}
			<p class="text-sm whitespace-pre-line text-gray-300">{tournament.description}</p>
		{/if}

		<nav
			aria-label={m.tournament_sections()}
			class="no-scrollbar flex justify-between gap-3 overflow-x-auto border-b border-[#3C3C3C] text-sm tablet-sm:justify-start tablet-sm:gap-7 tablet-sm:text-[15px] desktop-sm:pr-90"
		>
			{#each tabs as { tab, label } (tab)}
				<a
					href={viewHref({ tab })}
					aria-current={activeTab === tab ? 'page' : undefined}
					data-sveltekit-reset="false"
					class="flex min-h-10 shrink-0 items-center border-b-2 font-medium tablet-sm:min-h-11 {activeTab ===
					tab
						? 'border-pink-600 text-white'
						: 'border-transparent text-gray-300 hover:text-white'}"
				>
					{label}
				</a>
			{/each}
		</nav>

		<div class="relative flex flex-col gap-2.5 tablet-sm:gap-4">
			{#key tournament.slug}
				{#if activeTab === 'ranking'}
					{#if podium.length}
						<TournamentPodium
							entries={podium}
							format={tournament.format}
							{uidAliases}
							{highlightedTarget}
						/>
					{/if}
					<TournamentRanking
						ranking={tournament.ranking ?? []}
						participantCount={tournament.participantCount}
						summary={tournament.description}
						{uidAliases}
						{highlightedTarget}
					/>
				{:else if activeTab === 'standings'}
					<TournamentStandings {tournament} {podium} {uidAliases} {highlightedTarget} />
				{:else if activeTab === 'matches'}
					<TournamentBracket
						matches={tournament.matches}
						{uidAliases}
						viewMode={view.matchesView}
						round={view.round}
						currentRound={tournament.status === 'ongoing' ? currentRound(tournament) : undefined}
						bracketHref={viewHref({ tab: 'matches' })}
						listHref={viewHref({ tab: 'matches', view: 'list' })}
						onSelectMatch={openMatch}
						onRoundChange={handleBracketRoundChange}
					/>
				{:else if activeTab === 'mappools'}
					<TournamentMappools
						mappools={tournament.mappools}
						round={view.round}
						roundHref={(round) => viewHref({ tab: 'mappools', round })}
						{highlightedTarget}
					/>
				{:else if activeTab === 'qualifiers'}
					{#key view.qualifiersView}
						<TournamentQualifiers
							entries={view.qualifiersView === 'team' ? teamQualifiers : qualifiers}
							view={view.qualifiersView}
							views={qualifiers.length && teamQualifiers.length
								? { individual: qualifiers.length, team: teamQualifiers.length }
								: undefined}
							viewHref={(option) =>
								viewHref({ tab: 'qualifiers', view: option === 'team' ? option : null })}
							mappools={tournament.mappools}
							standings={tournament.standings}
							{uidAliases}
							{highlightedTarget}
						/>
					{/key}
				{:else if activeTab === 'staff'}
					<TournamentStaff staff={tournament.staff} {highlightedTarget} />
				{/if}
			{/key}
		</div>
	</div>
</ContentLayout>
