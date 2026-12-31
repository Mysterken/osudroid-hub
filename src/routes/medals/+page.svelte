<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import ContentLayout from '#lib/components/layouts/ContentLayout.svelte';
	import Seo from '#lib/components/layouts/Seo.svelte';
	import Segmented from '#lib/components/ui/Segmented.svelte';
	import MedalCategory from '#lib/components/users/medals/MedalCategory.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { localHref } from '#lib/utils/localHref.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const medals = $derived(data.medals);
	const categories = $derived(medals.categories.filter((category) => category.medals.length));

	const view = $derived(page.url.searchParams.get('view') === 'list' ? 'list' : 'icons');
	/** The first medal shows what an icon opens, until another one is chosen. */
	let selected = $derived(categories[0]?.medals.find((medal) => medal.name !== null)?.id);

	function showView(next: 'icons' | 'list') {
		const url = new URL(page.url.href);
		if (next === 'list') url.searchParams.set('view', next);
		else url.searchParams.delete('view');
		goto(url, { replaceState: true, reset: false });
	}
</script>

<Seo
	title="{m.medals()} - osu!droid Hub"
	description={m.medals_page_description()}
	noindex={data.uid !== null}
/>

<ContentLayout>
	<div class="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
		<div class="min-w-0 max-tablet-sm:w-full">
			<div class="flex items-baseline justify-between gap-3">
				<h1 class="text-2xl leading-tight font-bold text-white tablet-sm:text-[28px]">
					{m.medals()}
				</h1>
				{#if medals.enabled}
					<span class="text-[13px] text-gray-300 tablet-sm:hidden">
						{m.medals_count({ count: medals.total })}
					</span>
				{/if}
			</div>
			<p class="mt-1 text-[13px] text-gray-300 tablet-sm:text-[15px]">
				{medals.enabled ? m.medals_subtitle() : m.medals_unavailable()}
			</p>
		</div>
		{#if medals.enabled}
			<div class="flex items-center gap-4 max-tablet-sm:w-full">
				<span class="text-[15px] text-gray-300 max-tablet-sm:hidden">
					{m.medals_count({ count: medals.total })}
				</span>
				<Segmented
					label={m.medals_view()}
					value={view}
					options={[
						{ value: 'icons', label: m.medals_view_icons() },
						{ value: 'list', label: m.medals_view_list() }
					]}
					onchange={showView}
					class="grow"
				/>
			</div>
		{/if}
	</div>

	{#if medals.enabled && data.uid !== null}
		<div
			class="mt-3 rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] px-3.5 py-3 tablet-sm:mt-4 tablet-sm:px-5"
		>
			<div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
				<p class="text-sm font-semibold text-white">
					{m.medals_player({ uid: data.uid })} ·
					{m.medals_progress({ earned: medals.earnedCount, total: medals.total })}
				</p>
				<a
					href={localHref(`/users/${data.uid}`)}
					class="text-[13px] font-semibold text-pink-400 hover:underline"
				>
					{m.medals_view_profile()}
				</a>
			</div>
			<p class="mt-1 text-[13px] text-gray-400">{m.medals_collected_note()}</p>
		</div>
	{/if}

	<div
		class="mt-3 grid items-stretch gap-3 tablet-sm:mt-5 tablet-sm:gap-4 {view === 'icons'
			? 'desktop-sm:grid-cols-2'
			: ''}"
	>
		{#each categories as category (category.id)}
			<MedalCategory
				{category}
				{view}
				showState={data.uid !== null}
				{selected}
				onselect={(id) => (selected = id)}
			/>
		{/each}
	</div>
</ContentLayout>
