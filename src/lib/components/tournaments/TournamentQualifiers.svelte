<script lang="ts">
	import PlayerAvatars from '#lib/components/tournaments/PlayerAvatars.svelte';
	import PlayerName from '#lib/components/tournaments/PlayerName.svelte';
	import TabSearch from '#lib/components/tournaments/TabSearch.svelte';
	import type {
		TournamentMappoolRound,
		TournamentPlayer,
		TournamentStanding
	} from '#lib/models/tournament.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { formatDecimal, formatNumber } from '#lib/utils/format.ts';
	import { getModColor } from '#lib/utils/modColors.ts';
	import {
		createQualifierBoard,
		isZSum,
		type QualifierEntry,
		type QualifierKey
	} from '#lib/utils/qualifierBoard.ts';
	import {
		findMatchedAlias,
		isLinkedPlayer,
		type UidAliases
	} from '#lib/utils/tournamentAliases.ts';
	import { findPoolMap } from '#lib/utils/tournamentPools.ts';
	import { ArrowDownIcon, ArrowUpIcon, ChevronDownIcon, ChevronsUpDownIcon } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';

	let {
		entries,
		view,
		views,
		viewHref,
		mappools,
		standings,
		uidAliases,
		highlightedTarget
	}: {
		entries: QualifierEntry[];
		view: 'individual' | 'team';
		/** Size of both tables, where an event ranked its players and its teams. */
		views?: { individual: number; team: number };
		viewHref: (view: 'individual' | 'team') => string;
		mappools: TournamentMappoolRound[];
		standings: TournamentStanding[];
		uidAliases: UidAliases;
		highlightedTarget: string | null;
	} = $props();

	const board = $derived(createQualifierBoard(entries));

	let search = $state('');
	// Seeds that do not follow the total, such as those from a z-sum, keep the order of the event
	let sortKey = $state<QualifierKey>(untrack(() => (board.isSeededByTotal ? 'total' : 'seed')));
	let isReversed = $state(false);
	/** The mod whose maps are shown on their own, and on desktop its total. */
	let openMod = $state('');
	const opened = new SvelteSet<QualifierEntry>();

	const query = $derived(search.trim().toLowerCase());
	const shown = $derived(
		board.sort(
			entries.filter(
				({ uid, username, group }) =>
					!query ||
					username.toLowerCase().includes(query) ||
					group?.toLowerCase().includes(query) ||
					findMatchedAlias(uidAliases, uid, username, query)
			),
			sortKey,
			isReversed
		)
	);

	const slotsOfMod = $derived(board.mods.find(({ mod }) => mod === openMod)?.slots ?? []);
	const hasModTotal = $derived(slotsOfMod.length > 1);
	const slotKey = (slot: string): QualifierKey => `slot:${slot}`;
	const modTotalKey = $derived<QualifierKey>(`mod:${openMod}`);
	const chosenSlot = $derived(sortKey.startsWith('slot:') ? sortKey.slice(5) : undefined);
	const chosenMap = $derived(
		findPoolMap(mappools, { round: 'Qualifiers' }, chosenSlot) ??
			findPoolMap(mappools, { round: 'Qualifier' }, chosenSlot)
	);
	const scoreCount = $derived(
		entries.filter((entry) => board.valueOf(entry, sortKey) !== undefined).length
	);

	function sortBy(key: QualifierKey): void {
		isReversed = sortKey === key && !isReversed;
		sortKey = key;
	}

	function chooseMod(mod: string, slots: string[]): void {
		openMod = mod;
		sortBy(slots.length === 1 ? slotKey(slots[0]) : `mod:${mod}`);
	}

	/** A map column of another mod closes the one that is open. */
	function chooseSlot(slot: string): void {
		if (!slotsOfMod.includes(slot)) openMod = '';
		sortBy(slotKey(slot));
	}

	function chooseWhole(key: 'seed' | 'total'): void {
		openMod = '';
		sortBy(key);
	}

	function format(entry: QualifierEntry, key: QualifierKey): string {
		const value = board.valueOf(entry, key);
		if (value === undefined) return '—';
		return key === 'total' && isZSum(entry) ? formatDecimal(value) : formatNumber(value);
	}

	/** Gold, silver and bronze, and grey for the rest. */
	function scoreColor(rank?: number): string {
		if (rank === 1) return 'font-bold text-yellow-400';
		if (rank === 2) return 'font-bold text-white';
		if (rank === 3) return 'font-bold text-orange-400';
		return 'text-gray-400';
	}
	function rankFill(rank?: number): string | undefined {
		if (rank === 1) return 'bg-[#FFD43B] text-black';
		if (rank === 2) return 'bg-[#C7CBD4] text-black';
		return rank === 3 ? 'bg-[#FB923C] text-black' : undefined;
	}

	const teams = $derived(
		new Map(standings.map((entry) => [entry.teamName?.trim().toLowerCase(), entry.players]))
	);
	const playersOf = ({
		uid,
		username
	}: QualifierEntry): Pick<TournamentPlayer, 'uid' | 'username'>[] =>
		(view === 'team' && teams.get(username.trim().toLowerCase())) || [{ uid, username }];

	const isHighlighted = (entry: QualifierEntry) =>
		isLinkedPlayer(uidAliases, entry, highlightedTarget);
	const aliasOf = ({ uid, username }: QualifierEntry) =>
		findMatchedAlias(uidAliases, uid, username, query || highlightedTarget);

	/** All maps do not fit a tablet: the names stay in view while the scores scroll. */
	const STICKY = 'max-desktop-sm:sticky max-desktop-sm:left-0 max-desktop-sm:z-1';
	const CHIP =
		'flex min-h-9.5 grow cursor-pointer items-center justify-center gap-1 rounded-[10px] border px-1.5 text-[13px] font-semibold whitespace-nowrap tablet-sm:min-h-8.5 tablet-sm:grow-0 tablet-sm:px-3.5 tablet-sm:text-sm';
	const chipState = (active: boolean, color = 'text-gray-100') =>
		active
			? 'border-transparent bg-[#E5E5E5] text-black'
			: `border-[#3C3C3C] bg-[#2A2A2A] hover:border-[#5A5A5A] ${color}`;
</script>

{#snippet chip(label: string, active: boolean, color: string | undefined, onclick: () => void)}
	<button
		type="button"
		{onclick}
		aria-pressed={active}
		class="{CHIP} basis-0 tablet-sm:basis-auto {chipState(active, color)}"
	>
		{label}
		{#if active && isReversed}<ArrowUpIcon size={14} aria-hidden="true" />{/if}
	</button>
{/snippet}

{#snippet column(
	label: string,
	key: QualifierKey,
	onclick: () => void,
	color = 'text-gray-300',
	classes = 'text-right'
)}
	{const active = $derived(sortKey === key)}
	<th
		scope="col"
		aria-sort={active ? ((key === 'seed') === isReversed ? 'descending' : 'ascending') : undefined}
		class="p-0 font-semibold {classes} {active ? 'bg-white/5' : ''}"
	>
		<button
			type="button"
			{onclick}
			class="inline-flex min-h-10 cursor-pointer items-center gap-0.5 px-2 whitespace-nowrap hover:underline desktop-sm:px-1.25 {active
				? 'text-pink-400'
				: color}"
		>
			{label}
			{#if !active}
				<ChevronsUpDownIcon size={13} aria-hidden="true" />
			{:else if isReversed}
				<ArrowUpIcon size={13} aria-hidden="true" />
			{:else}
				<ArrowDownIcon size={13} aria-hidden="true" />
			{/if}
		</button>
	</th>
{/snippet}

{#snippet score(entry: QualifierEntry, key: QualifierKey, classes = '')}
	{const rank = $derived(board.rankOf(entry, key))}
	<td
		class="px-2 text-right whitespace-nowrap desktop-sm:px-1.25 tabular-nums {classes} {scoreColor(
			rank
		)} {sortKey === key ? 'bg-white/5' : ''}"
	>
		{format(entry, key)}
		{#if rank}<span class="sr-only">{m.qualifiers_rank({ rank })}</span>{/if}
	</td>
{/snippet}

<div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 tablet-sm:gap-y-3">
	{#if views}
		<div
			class="flex gap-2 max-tablet-sm:order-1 max-tablet-sm:w-full tablet-sm:rounded-[10px] tablet-sm:border tablet-sm:border-[#3C3C3C] tablet-sm:bg-[#2A2A2A] tablet-sm:p-0.5"
		>
			{#each ['individual', 'team'] as const as option (option)}
				<a
					href={viewHref(option)}
					aria-current={view === option ? 'true' : undefined}
					data-sveltekit-reset="false"
					class="flex min-h-9 flex-1 items-center justify-center rounded-[10px] border px-3 text-[13px] font-semibold whitespace-nowrap tablet-sm:min-h-7.5 tablet-sm:rounded-lg tablet-sm:border-0 tablet-sm:text-sm {view ===
					option
						? 'border-transparent bg-[#E5E5E5] text-black'
						: 'border-[#3C3C3C] bg-[#2A2A2A] text-gray-200 hover:text-white'}"
				>
					{option === 'team'
						? m.qualifiers_team({ count: views.team })
						: m.qualifiers_individual({ count: views.individual })}
				</a>
			{/each}
		</div>
	{/if}
	<div
		role="group"
		aria-label={m.archive_sort_by()}
		class="flex flex-wrap items-center gap-1.5 phone-sm:gap-2 max-tablet-sm:order-2 max-tablet-sm:w-full"
	>
		<span class="mr-1 text-sm text-gray-300 max-tablet-sm:hidden" aria-hidden="true">
			{m.archive_sort_by()}
		</span>
		{#if !board.isSeededByTotal}
			{@render chip(m.qualifiers_seed(), sortKey === 'seed', undefined, () => chooseWhole('seed'))}
		{/if}
		{@render chip(m.qualifiers_total(), sortKey === 'total', undefined, () => chooseWhole('total'))}
		{#each board.mods as { mod, slots } (mod)}
			{@render chip(mod, openMod === mod, getModColor(mod).text, () => chooseMod(mod, slots))}
		{/each}
		{#if board.mods.length}
			<span class="ml-1 hidden text-sm text-gray-300 desktop-sm:block">
				{m.qualifiers_click_column()}
			</span>
		{/if}
	</div>
	<TabSearch
		bind:value={search}
		label={m.qualifiers_filter_label()}
		placeholder={view === 'team'
			? m.standings_filter_placeholder()
			: m.qualifiers_filter_placeholder()}
		class="w-full tablet-sm:w-55 desktop-sm:w-auto"
	/>
</div>

<h2 class="sr-only">{m.qualifiers_title()}</h2>

<!-- Phone: the maps of the chosen mod, then one line per player that opens on all maps -->
{#if hasModTotal}
	<div class="-mt-1 flex flex-wrap gap-2 tablet-sm:hidden" role="group" aria-label={openMod}>
		{@render chip(
			slotsOfMod.length === 2
				? m.qualifiers_both({ mod: openMod })
				: m.qualifiers_all({ mod: openMod }),
			sortKey === modTotalKey,
			undefined,
			() => sortBy(modTotalKey)
		)}
		{#each slotsOfMod as slot (slot)}
			{@render chip(slot, chosenSlot === slot, undefined, () => chooseSlot(slot))}
		{/each}
	</div>
{/if}

{#if chosenSlot}
	<p class="flex items-baseline justify-between gap-3 text-[13px] text-gray-300 tablet-sm:text-sm">
		<span class="min-w-0 wrap-anywhere text-gray-100">
			<b class="mr-1 {getModColor(chosenSlot).text}">{chosenSlot}</b>
			{chosenMap?.title ?? ''}
		</span>
		<span class="shrink-0">{m.qualifiers_scores({ count: scoreCount })}</span>
	</p>
{/if}

{#if shown.length === 0}
	<p
		class="rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] px-4 py-10 text-center text-sm text-gray-300"
	>
		{m.qualifiers_empty()}
	</p>
{:else}
	<ol
		class="divide-y divide-[#3C3C3C] overflow-hidden rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] tablet-sm:hidden"
	>
		{#each shown as entry (entry)}
			{const rank = $derived(board.rankOf(entry, sortKey))}
			{const isOpen = $derived(opened.has(entry))}
			{const top = $derived(board.topSlots(entry))}
			{const isPart = $derived(sortKey.startsWith('mod:') || sortKey.startsWith('slot:'))}
			<li data-highlight={isHighlighted(entry) ? 'true' : undefined}>
				<div
					class="relative flex min-h-12 items-center gap-2 px-3 py-1.5 {isHighlighted(entry)
						? 'bg-pink-500/15 ring-1 ring-pink-400 ring-inset'
						: ''}"
				>
					<span class="flex w-8.5 shrink-0">
						{#if rank}
							<span
								class="text-[13px] font-bold tabular-nums {isPart && rankFill(rank)
									? `rounded-full px-1.5 py-px ${rankFill(rank)}`
									: scoreColor(rank)}"
							>
								#{rank}
							</span>
						{:else}
							<span class="text-gray-400">—</span>
						{/if}
					</span>
					<PlayerAvatars players={playersOf(entry)} small />
					{#if entry.countryCode}
						<span class="fi fi-{entry.countryCode.toLowerCase()} shrink-0 rounded-xs"></span>
					{/if}
					<span class="flex min-w-0 grow flex-col items-start gap-1 text-sm leading-tight">
						<PlayerName
							{...entry}
							alias={aliasOf(entry)}
							class="relative z-1 font-bold text-white"
						/>
						{#if isPart}
							<span class="text-xs text-gray-400">{m.seed_value({ seed: entry.rank })}</span>
						{/if}
						{#if entry.group || (!isPart && top.length && !isOpen)}
							<span class="flex flex-wrap items-center gap-1 text-[11px] leading-none font-bold">
								{#if entry.group}
									<span class="rounded bg-[#1E1E1E] px-1.5 py-0.75 text-gray-300">
										{entry.group}
									</span>
								{/if}
								{#if !isPart && !isOpen}
									{#each top.slice(0, 3) as { slot, rank: place } (slot)}
										<span class="rounded px-1.5 py-0.75 {rankFill(place)}">
											{slot}<span class="sr-only">&nbsp;{m.qualifiers_rank({ rank: place })}</span>
										</span>
									{/each}
									{#if top.length > 3}
										<span class="font-normal text-gray-300">+{top.length - 3}</span>
									{/if}
								{/if}
							</span>
						{/if}
					</span>
					<span
						class="shrink-0 text-[13px] tabular-nums {isPart
							? scoreColor(rank)
							: 'font-bold text-white'}"
					>
						{format(entry, sortKey === 'seed' ? 'total' : sortKey)}
					</span>
					{#if board.mods.length}
						<button
							type="button"
							onclick={() => (isOpen ? opened.delete(entry) : opened.add(entry))}
							aria-expanded={isOpen}
							aria-label={m.qualifiers_show_maps({ name: entry.username })}
							class="-mr-1 shrink-0 cursor-pointer text-gray-300 after:absolute after:inset-0"
						>
							<ChevronDownIcon size={16} class={isOpen ? 'rotate-180' : ''} />
						</button>
					{/if}
				</div>
				{#if isOpen}
					<dl class="grid grid-cols-2 gap-1.5 bg-[#E5E5E5] p-2 text-[13px]">
						{#each board.mods.flatMap(({ slots }) => slots) as slot (slot)}
							{const place = $derived(board.rankOf(entry, slotKey(slot)))}
							{const fill = $derived(rankFill(place))}
							<div
								class="flex min-h-7 items-center justify-between gap-2 rounded px-2 {fill
									? `font-bold ${fill}`
									: 'bg-[#F6F6F6] text-gray-700'}"
							>
								<dt class="font-bold {fill ? '' : getModColor(slot).dark}">{slot}</dt>
								<dd class="tabular-nums">
									{format(entry, slotKey(slot))}
									{#if place}<span class="sr-only">{m.qualifiers_rank({ rank: place })}</span>{/if}
								</dd>
							</div>
						{/each}
					</dl>
				{/if}
			</li>
		{/each}
	</ol>

	<div
		class="relative hidden overflow-x-auto rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] tablet-sm:block"
	>
		<table class="w-full text-[13px]">
			<thead class="border-b border-[#3C3C3C]">
				<tr>
					{@render column(
						m.qualifiers_seed(),
						'seed',
						() => chooseWhole('seed'),
						undefined,
						'text-left pl-1.5'
					)}
					<th scope="col" class="{STICKY} bg-[#2A2A2A] px-2 text-left font-semibold text-gray-300">
						{view === 'team' ? m.team() : m.player()}
					</th>
					{#if hasModTotal}
						{@render column(m.qualifiers_mod_total({ mod: openMod }), modTotalKey, () =>
							sortBy(modTotalKey)
						)}
					{/if}
					{@render column(
						m.qualifiers_total(),
						'total',
						() => chooseWhole('total'),
						undefined,
						`text-right ${openMod ? 'max-desktop-sm:hidden' : ''}`
					)}
					{#each board.mods as { mod, slots } (mod)}
						{#each slots as slot (slot)}
							{@render column(
								slot,
								slotKey(slot),
								() => chooseSlot(slot),
								getModColor(slot).text,
								`text-right ${openMod && openMod !== mod ? 'max-desktop-sm:hidden' : ''}`
							)}
						{/each}
					{/each}
					{#if openMod}
						{@render column(
							m.qualifiers_total(),
							'total',
							() => chooseWhole('total'),
							undefined,
							'text-right desktop-sm:hidden'
						)}
					{/if}
				</tr>
			</thead>
			<tbody class="divide-y divide-[#3C3C3C]">
				{#each shown as entry (entry)}
					<tr
						data-highlight={isHighlighted(entry) ? 'true' : undefined}
						class="h-11 {isHighlighted(entry)
							? 'bg-pink-500/15 ring-1 ring-pink-400 ring-inset'
							: 'hover:bg-[#333]'}"
					>
						<td class="px-3 whitespace-nowrap text-gray-300 tabular-nums desktop-sm:pr-1">
							{entry.rank}
							{#if entry.group}
								<span class="ml-1 rounded bg-[#1E1E1E] px-1.5 py-0.5 text-[11px]">
									{entry.group}
								</span>
							{/if}
						</td>
						<td
							class="{STICKY} px-2 desktop-sm:pr-0 {isHighlighted(entry)
								? 'bg-[#4A2A3A]'
								: 'bg-[#2A2A2A]'}"
						>
							<span class="flex min-w-42 items-center desktop-sm:min-w-41 gap-2 leading-tight">
								<PlayerAvatars players={playersOf(entry)} small />
								{#if entry.countryCode}
									<span class="fi fi-{entry.countryCode.toLowerCase()} shrink-0 rounded-xs"></span>
								{/if}
								<PlayerName
									{...entry}
									alias={aliasOf(entry)}
									class="font-semibold text-white"
									whole
								/>
							</span>
						</td>
						{#if hasModTotal}{@render score(entry, modTotalKey)}{/if}
						{@render score(entry, 'total', openMod ? 'max-desktop-sm:hidden' : '')}
						{#each board.mods as { mod, slots } (mod)}
							{#each slots as slot (slot)}
								{@render score(
									entry,
									slotKey(slot),
									openMod && openMod !== mod ? 'max-desktop-sm:hidden' : ''
								)}
							{/each}
						{/each}
						{#if openMod}{@render score(entry, 'total', 'desktop-sm:hidden')}{/if}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
	{#if openMod}
		<p class="-mt-1 hidden text-[13px] text-gray-300 tablet-sm:block desktop-sm:hidden">
			{m.qualifiers_total_every_map()}
		</p>
	{/if}
{/if}
