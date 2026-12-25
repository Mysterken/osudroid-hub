<script lang="ts">
	import { ChevronRightIcon } from '@lucide/svelte';
	import ContentCard from '#lib/components/layouts/ContentCard.svelte';
	import ContentLayout from '#lib/components/layouts/ContentLayout.svelte';
	import Footer from '#lib/components/layouts/Footer.svelte';
	import Seo from '#lib/components/layouts/Seo.svelte';
	import SearchBar from '#lib/components/ui/SearchBar.svelte';
	import MedalCard from '#lib/components/users/medals/MedalCard.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { localHref } from '#lib/utils/localHref.ts';
	import type { PageProps } from './$types';

	/** Above this many medals the categories start folded. */
	const OPEN_UP_TO = 60;

	let { data }: PageProps = $props();
	const view = $derived(data.medals);
	const categories = $derived(
		view.categories.map((category) => ({
			...category,
			shown: category.medals.filter((medal) => medal.name !== null),
			locked: category.medals.filter((medal) => medal.name === null)
		}))
	);
</script>

<Seo
	title="{m.medals()} - osu!droid Hub"
	description={m.medals_page_description()}
	noindex={data.uid !== null}
/>

<SearchBar />

<ContentLayout>
	<ContentCard>
		<h1 class="text-2xl font-bold text-white">{m.medals()}</h1>
		{#if !view.enabled}
			<p class="mt-2 text-sm text-gray-300">{m.medals_unavailable()}</p>
		{:else if data.uid !== null}
			<p class="mt-2 text-sm text-gray-200">
				{m.medals_player({ uid: data.uid })} ·
				{m.medals_progress({ earned: view.earnedCount, total: view.total })}
			</p>
			<a
				href={localHref(`/users/${data.uid}`)}
				class="text-sm font-semibold text-pink-400 hover:text-pink-300"
			>
				{m.medals_view_profile()}
			</a>
			<p class="mt-2 text-xs text-gray-400">{m.medals_collected_note()}</p>
		{:else}
			<p class="mt-2 text-sm text-gray-300">{m.medals_page_description()}</p>
		{/if}
	</ContentCard>

	{#each categories as category (category.id)}
		{#if category.medals.length}
			<!-- A large set starts folded, so the category list fits on a phone screen -->
			<details open={view.total <= OPEN_UP_TO} class="group">
				<summary
					class="flex cursor-pointer list-none items-center gap-2 px-3 py-2 tablet-sm:px-0 [&::-webkit-details-marker]:hidden"
				>
					<ChevronRightIcon
						size={18}
						class="shrink-0 text-pink-400 transition-transform group-open:rotate-90"
						aria-hidden="true"
					/>
					<h2 class="text-lg font-bold text-white">{category.name}</h2>
					<span class="ml-auto text-sm text-gray-300">
						{data.uid === null
							? category.medals.length
							: `${category.medals.filter((medal) => medal.earned).length}/${category.medals.length}`}
					</span>
				</summary>
				<ul class="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-2 px-3 tablet-sm:px-0">
					{#each category.shown as medal (medal.id)}
						<li><MedalCard {medal} showState={data.uid !== null} /></li>
					{/each}
					<!-- Locked secrets all look alike, so one card stands for them -->
					{#if category.locked.length}
						<li>
							<MedalCard
								medal={{
									...category.locked[0],
									description: m.medals_secret_count({ count: category.locked.length })
								}}
								showState={data.uid !== null}
							/>
						</li>
					{/if}
				</ul>
			</details>
		{/if}
	{/each}
</ContentLayout>

<Footer />
