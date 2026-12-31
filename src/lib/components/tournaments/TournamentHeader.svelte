<script lang="ts">
	import TournamentArt from '#lib/components/tournaments/TournamentArt.svelte';
	import TournamentTags from '#lib/components/tournaments/TournamentTags.svelte';
	import ExternalLink from '#lib/components/ui/ExternalLink.svelte';
	import type { Tournament } from '#lib/models/tournament.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { formatDate, formatDateRange } from '#lib/utils/format.ts';
	import { localHref } from '#lib/utils/localHref.ts';
	import { countTournamentPlayers } from '#lib/utils/tournamentPlayers.ts';
	import {
		BookOpenIcon,
		ChevronDownIcon,
		ChevronLeftIcon,
		MessagesSquareIcon,
		MonitorPlayIcon,
		NetworkIcon,
		NewspaperIcon,
		ScrollTextIcon,
		Table2Icon,
		TrophyIcon
	} from '@lucide/svelte';

	let { tournament }: { tournament: Tournament } = $props();
	let isRulesOpen = $state(false);

	const dates = $derived.by(() => {
		const date = formatDate(tournament.startDate);
		if (tournament.status === 'ongoing') return m.tournament_started({ date });
		if (tournament.status === 'upcoming' && !tournament.endDate)
			return m.tournament_starts({ date });
		return formatDateRange(tournament.startDate, tournament.endDate);
	});
	const facts = $derived.by(() => {
		const players = countTournamentPlayers(tournament);
		const maps = tournament.mappools.reduce((sum, round) => sum + round.maps.length, 0);
		return [
			players && m.tournament_players({ count: players }),
			maps && m.maps_count({ count: maps }),
			tournament.matches.length && m.tournament_matches({ count: tournament.matches.length })
		].filter(Boolean);
	});
	const links = $derived.by(() => {
		const { sheet, bracket, discord, stream, wiki, results, forum } = tournament.links;
		return [
			{ label: m.archive_sheet(), url: sheet, Icon: Table2Icon },
			{ label: m.bracket(), url: bracket, Icon: NetworkIcon },
			{ label: 'Discord', url: discord, Icon: MessagesSquareIcon },
			{ label: m.link_stream(), url: stream, Icon: MonitorPlayIcon },
			{ label: m.link_rules(), url: wiki, Icon: ScrollTextIcon },
			{ label: m.link_results(), url: results, Icon: TrophyIcon },
			{ label: m.link_forum(), url: forum, Icon: NewspaperIcon }
		].filter((link): link is typeof link & { url: string } => Boolean(link.url));
	});
	const rules = $derived(
		[
			{ title: m.format(), text: tournament.rules?.format },
			{ title: m.rules_elimination(), text: tournament.rules?.elimination },
			{ title: m.rules_scoring(), text: tournament.rules?.scoring },
			{ title: m.rules_win_condition(), text: tournament.rules?.winCondition }
		].filter((rule) => rule.text)
	);
</script>

<div class="flex flex-col gap-2.5 tablet-sm:gap-4">
	<a
		href={localHref('/tournaments')}
		class="inline-flex min-h-6 items-center gap-1 self-start text-[13px] text-gray-300 hover:text-white tablet-sm:text-sm"
	>
		<ChevronLeftIcon size={16} aria-hidden="true" />
		{m.all_tournaments()}
	</a>

	<div class="overflow-hidden rounded-xl border border-[#3C3C3C] bg-[#2A2A2A]">
		<div
			class="relative flex min-h-30 overflow-hidden flex-col justify-end gap-2 p-3 tablet-sm:min-h-47 tablet-sm:gap-3 tablet-sm:p-6"
		>
			<TournamentArt bannerUrl={tournament.bannerUrl} accentColor={tournament.accentColor} eager />
			<div class="relative">
				<TournamentTags
					shortName={tournament.shortName}
					format={tournament.format}
					status={tournament.status}
				/>
			</div>
			<div class="art-shade min-w-0">
				<h1
					class="text-[19px] leading-tight font-bold wrap-anywhere text-white phone-lg:text-2xl tablet-sm:text-3xl"
				>
					{tournament.name}
				</h1>
				<p
					class="mt-1 flex flex-wrap gap-x-1 text-[13px] text-gray-200 tablet-sm:mt-1.5 tablet-sm:text-[15px]"
				>
					{#each [dates, ...facts] as fact, i (i)}
						<!-- The dates get their own line on a phone -->
						<span class={i ? 'whitespace-nowrap' : 'max-tablet-sm:w-full'}>
							{fact}{#if i < facts.length}<span class={i ? '' : 'max-tablet-sm:hidden'}>
									&nbsp;·
								</span>{/if}
						</span>
					{/each}
				</p>
			</div>
		</div>

		{#if links.length || rules.length}
			<div
				class="flex bg-[#E5E5E5] {links.length > 3
					? 'text-xs phone-lg:text-[13px]'
					: 'text-[13px]'} font-semibold text-black tablet-sm:min-h-11 tablet-sm:px-3 tablet-sm:text-[15px] {links.length
					? 'min-h-9'
					: 'max-tablet-sm:hidden'}"
			>
				<div class="flex grow flex-wrap divide-x divide-black/15 tablet-sm:divide-x-0">
					{#each links as { label, url, Icon } (label)}
						<ExternalLink
							href={url}
							class="flex min-h-9 grow items-center justify-center gap-1 px-1 phone-sm:gap-1.5 phone-sm:px-1.5 whitespace-nowrap hover:bg-[#D2D2D2] tablet-sm:grow-0 tablet-sm:gap-2 tablet-sm:px-3"
						>
							<Icon size={17} aria-hidden="true" />
							{label}
						</ExternalLink>
					{/each}
				</div>
				{#if rules.length}
					<button
						type="button"
						onclick={() => (isRulesOpen = !isRulesOpen)}
						aria-expanded={isRulesOpen}
						class="hidden shrink-0 cursor-pointer items-center gap-2 px-3 hover:bg-[#D2D2D2] tablet-sm:flex"
					>
						{m.rules_title()}
						<ChevronDownIcon
							size={17}
							class="transition-transform {isRulesOpen ? 'rotate-180' : ''}"
							aria-hidden="true"
						/>
					</button>
				{/if}
			</div>
		{/if}
	</div>

	{#if rules.length}
		<section
			class="rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] {isRulesOpen
				? ''
				: 'tablet-sm:hidden'}"
		>
			<button
				type="button"
				onclick={() => (isRulesOpen = !isRulesOpen)}
				aria-expanded={isRulesOpen}
				class="flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 text-left text-sm font-semibold text-white tablet-sm:hidden"
			>
				<BookOpenIcon size={17} class="text-gray-300" aria-hidden="true" />
				<span class="grow">{m.rules_title()}</span>
				<ChevronDownIcon
					size={17}
					class="text-gray-400 transition-transform {isRulesOpen ? 'rotate-180' : ''}"
					aria-hidden="true"
				/>
			</button>
			{#if isRulesOpen}
				<dl
					class="grid grid-cols-[minmax(0,1fr)] gap-4 wrap-anywhere border-[#3C3C3C] p-3 text-[13px] max-tablet-sm:border-t tablet-sm:grid-cols-2 tablet-sm:gap-6 tablet-sm:p-6 tablet-sm:text-sm"
				>
					{#each rules as { title, text } (title)}
						<div>
							<dt class="mb-1 font-semibold text-white">{title}</dt>
							<dd class="leading-relaxed whitespace-pre-line text-gray-300">{text}</dd>
						</div>
					{/each}
				</dl>
			{/if}
		</section>
	{/if}
</div>
