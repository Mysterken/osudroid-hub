<script lang="ts">
	import ContentCard from '#lib/components/layouts/ContentCard.svelte';
	import ContentLayout from '#lib/components/layouts/ContentLayout.svelte';
	import Footer from '#lib/components/layouts/Footer.svelte';
	import Seo from '#lib/components/layouts/Seo.svelte';
	import SearchBar from '#lib/components/ui/SearchBar.svelte';
	import MedalCard from '#lib/components/users/medals/MedalCard.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { localHref } from '#lib/utils/localHref.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const view = $derived(data.medals);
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

	{#each view.categories as category (category.id)}
		{#if category.medals.length}
			<section aria-labelledby="medals-{category.id}">
				<h2 id="medals-{category.id}" class="mb-2 px-3 text-lg font-bold text-white tablet-sm:px-0">
					{category.name}
				</h2>
				<ul class="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-2 px-3 tablet-sm:px-0">
					{#each category.medals as medal (medal.id)}
						<li><MedalCard {medal} showState={data.uid !== null} /></li>
					{/each}
				</ul>
			</section>
		{/if}
	{/each}
</ContentLayout>

<Footer />
