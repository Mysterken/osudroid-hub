<script lang="ts">
	import ContentLayout from '#lib/components/layouts/ContentLayout.svelte';
	import Seo from '#lib/components/layouts/Seo.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { ChangelogRelease } from '#lib/utils/changelog.ts';
	import { formatDate } from '#lib/utils/format.ts';
	import { ChevronDownIcon } from '@lucide/svelte';
	import { onMount } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const KINDS: Record<string, string> = {
		Added: 'text-green-400 border-green-400/50 bg-green-400/10 [--dot:var(--color-green-400)]',
		Changed:
			'text-yellow-400 border-yellow-400/50 bg-yellow-400/10 [--dot:var(--color-yellow-400)]',
		Fixed: 'text-pink-400 border-pink-400/50 bg-pink-400/10 [--dot:var(--color-pink-400)]'
	};
	const OTHER = 'text-gray-200 border-gray-400/50 bg-white/5 [--dot:var(--color-gray-300)]';

	const idOf = (release: ChangelogRelease) =>
		release.version ? `v${release.version}` : 'next-release';

	/** On a phone only the newest release starts open; wider screens show them all. */
	// svelte-ignore state_referenced_locally
	const opened = new SvelteSet([idOf(data.releases[0])]);

	/** The release at the top of the window, marked in the list of versions. */
	// svelte-ignore state_referenced_locally
	let current = $state(idOf(data.releases[0]));
	let list = $state<HTMLElement>();

	function follow() {
		const cards = [...(list?.children ?? [])];
		const isAtEnd = window.innerHeight + window.scrollY >= document.body.scrollHeight - 2;
		const passed = cards.filter((card) => card.getBoundingClientRect().top <= 140);
		// The last releases can be too short to ever reach the top
		const linked = isAtEnd && cards.find((card) => `#${card.id}` === location.hash);
		current = (linked || passed.at(-1) || cards[0])?.id ?? current;
	}

	onMount(() => {
		if (location.hash) opened.add(location.hash.slice(1));
		follow();
	});
</script>

<svelte:window onscroll={follow} />

<Seo title="{m.changelog()} - osu!droid Hub" description={m.changelog_description()} />

<ContentLayout>
	<h1 class="text-2xl leading-tight font-bold text-white tablet-sm:text-[28px]">
		{m.changelog()}
	</h1>
	<p class="mt-1 text-[13px] text-gray-300 tablet-sm:text-[15px]">{m.changelog_subtitle()}</p>

	<div
		class="mt-3 flex flex-col gap-3 tablet-sm:mt-6 tablet-sm:gap-4 tablet-lg:grid tablet-lg:grid-cols-[220px_1fr] tablet-lg:items-start tablet-lg:gap-8"
	>
		<nav
			aria-label={m.changelog_versions()}
			class="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3 tablet-sm:mx-0 tablet-sm:px-0 tablet-lg:sticky tablet-lg:top-6 tablet-lg:flex-col tablet-lg:gap-1"
		>
			{#each data.releases as release (idOf(release))}
				{const id = $derived(idOf(release))}
				<a
					href="#{id}"
					onclick={() => opened.add(id)}
					aria-current={current === id ? 'true' : undefined}
					class="flex min-h-9 shrink-0 items-center justify-between gap-2 rounded-[10px] border px-2.5 text-[13px] font-semibold whitespace-nowrap tablet-sm:px-3.5 tablet-lg:text-[15px] {current ===
					id
						? 'border-transparent bg-[#E5E5E5] text-black tablet-lg:border-[#3C3C3C] tablet-lg:bg-[#2A2A2A] tablet-lg:text-pink-400'
						: 'border-[#3C3C3C] bg-[#2A2A2A] text-gray-200 hover:text-white tablet-lg:border-transparent tablet-lg:bg-transparent tablet-lg:hover:bg-[#2A2A2A]'}"
				>
					{#if release.version}
						{release.version}
					{:else}
						<span class="tablet-lg:hidden">{m.changelog_next_short()}</span>
						<span class="max-tablet-lg:hidden">{m.changelog_next()}</span>
					{/if}
					<span
						class="text-[13px] font-normal max-tablet-lg:hidden {current === id
							? 'text-pink-400'
							: 'text-gray-400'}"
					>
						{release.date ? formatDate(release.date) : m.changelog_not_live()}
					</span>
				</a>
			{/each}
		</nav>

		<div bind:this={list} class="flex min-w-0 flex-col gap-3 tablet-sm:gap-4">
			{#each data.releases as release (idOf(release))}
				{const id = $derived(idOf(release))}
				{const isOpen = $derived(opened.has(id))}
				<section
					{id}
					aria-labelledby="{id}-title"
					class="scroll-mt-4 rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] px-3.5 tablet-sm:px-6 tablet-lg:scroll-mt-6"
				>
					<div
						class="relative flex min-h-13 items-center gap-x-3 py-2.5 tablet-sm:border-b tablet-sm:border-[#3C3C3C] tablet-sm:py-4"
					>
						<div
							class="flex min-w-0 grow flex-wrap items-baseline gap-x-2.5 tablet-sm:justify-between"
						>
							<h2
								id="{id}-title"
								class="flex flex-wrap items-baseline gap-x-2.5 text-lg font-bold tablet-sm:text-xl {release.version
									? 'text-white'
									: 'text-pink-400'}"
							>
								{release.version ?? m.changelog_next()}
								{#if release.name}
									<span lang="en" class="text-[13px] font-normal text-gray-300 tablet-sm:text-sm">
										{release.name}
									</span>
								{/if}
							</h2>
							<p
								class="text-[13px] tablet-sm:text-sm {release.date
									? 'text-gray-400'
									: 'rounded border border-pink-400/40 bg-pink-400/10 px-2 py-0.5 text-pink-300'}"
							>
								{release.date ? formatDate(release.date) : m.changelog_not_live()}
							</p>
						</div>
						<button
							type="button"
							aria-expanded={isOpen}
							aria-controls="{id}-changes"
							onclick={() => (isOpen ? opened.delete(id) : opened.add(id))}
							class="flex shrink-0 cursor-pointer items-center gap-1.5 text-[13px] text-gray-400 after:absolute after:inset-0 tablet-sm:hidden"
						>
							{m.changelog_changes({ count: release.changes })}
							<ChevronDownIcon size={16} class={isOpen ? 'rotate-180' : ''} aria-hidden="true" />
						</button>
					</div>
					<!-- Written in English only -->
					<div
						id="{id}-changes"
						lang="en"
						class="changelog flex flex-col gap-4 pb-4 tablet-sm:pt-4 tablet-sm:pb-6 {isOpen
							? ''
							: 'max-tablet-sm:hidden'}"
					>
						<!-- eslint-disable svelte/no-at-html-tags -- this project's own CHANGELOG.md -->
						{#if release.intro}<div class="text-gray-300">{@html release.intro}</div>{/if}
						{#each release.sections as section, i (i)}
							{const color = $derived(KINDS[section.kind] ?? OTHER)}
							<div class={color.match(/\[--dot.*/)?.[0]}>
								<h3
									class="mb-2 inline-block rounded-full border px-2.5 py-0.5 text-[13px] font-semibold tablet-sm:rounded {color}"
								>
									{section.kind}
								</h3>
								{@html section.html}
							</div>
						{/each}
						<!-- eslint-enable svelte/no-at-html-tags -->
					</div>
				</section>
			{/each}
		</div>
	</div>
</ContentLayout>

<style lang="postcss">
	@reference "../../app.css";

	.changelog :global {
		ul {
			@apply flex flex-col gap-2.5 text-sm leading-relaxed text-gray-300 tablet-sm:text-[15px];
		}
		li {
			@apply relative wrap-anywhere tablet-sm:pl-5;
		}
		li::before {
			@apply absolute top-[0.6em] left-0.5 size-1.5 rounded-full max-tablet-sm:hidden;
			content: '';
			background: var(--dot);
		}
		/* What a change is about: its own line on a phone, the start of the sentence elsewhere */
		b {
			@apply font-semibold text-white max-tablet-sm:block;
		}
		b i {
			@apply not-italic max-tablet-sm:hidden;
		}
		li > div {
			@apply tablet-sm:inline;
		}
		li > div::first-letter {
			@apply max-tablet-sm:uppercase;
		}
		li ul {
			@apply mt-1.5 gap-1.5;
		}
		li li {
			@apply pl-4;
		}
		li li::before {
			@apply block! size-1 bg-gray-400!;
		}
		strong {
			@apply font-semibold text-gray-100;
		}
		a {
			@apply text-pink-400 hover:underline;
		}
		code {
			@apply rounded bg-[#1E1E1E] px-1 py-0.5 text-[13px] text-gray-100;
		}
	}
</style>
