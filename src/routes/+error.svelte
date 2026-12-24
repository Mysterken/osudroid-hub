<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import Seo from '#lib/components/layouts/Seo.svelte';
	import { page } from '$app/state';
	import SearchBar from '#lib/components/ui/SearchBar.svelte';
	import ContentLayout from '#lib/components/layouts/ContentLayout.svelte';
	import Footer from '#lib/components/layouts/Footer.svelte';
	import { AlertCircleIcon } from '@lucide/svelte';
	import { localHref } from '#lib/utils/localHref.ts';

	const status = $derived(page.status);
	const title = $derived(status === 404 ? m.error_not_found_title() : m.error_generic_title());
	const message = $derived(
		// SvelteKit's own messages ("Not Found", "Internal Error") are English and say nothing useful
		page.error?.message && !['Not Found', 'Internal Error'].includes(page.error.message)
			? page.error.message
			: status === 404
				? m.error_not_found_message()
				: m.error_generic_message()
	);
</script>

<Seo title="{title} - osu!droid Hub" noindex />

<div class="flex min-h-dvh flex-col">
	<SearchBar />

	<div class="flex grow flex-col *:w-full *:grow">
		<ContentLayout>
			<div
				class="
			flex flex-col items-center justify-center text-center px-4
			grow
			w-full
		"
			>
				<AlertCircleIcon class="size-16 text-red-500 mb-6" />

				<!-- Status Code -->
				<h1 class="text-6xl font-extrabold text-white mb-4 animate-fade-in">
					{status}
				</h1>

				<!-- Title -->
				<h2 class="text-2xl font-semibold text-gray-300 mb-2 animate-fade-in delay-100">
					{title}
				</h2>

				<!-- Message -->
				<p class="text-gray-400 mb-6 max-w-md animate-fade-in delay-200">
					{message}
				</p>

				<a
					href={localHref('/')}
					data-sveltekit-preload-data
					class="mt-4 px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600 transition"
				>
					{m.back_to_home()}
				</a>
			</div>
		</ContentLayout>
	</div>

	<Footer />
</div>

<style>
	@keyframes fade-in {
		from {
			opacity: 0;
			transform: translateY(10px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}
	.animate-fade-in {
		animation: fade-in 0.4s ease forwards;
		opacity: 0;
	}
	.animate-fade-in.delay-100 {
		animation-delay: 0.1s;
	}
	.animate-fade-in.delay-200 {
		animation-delay: 0.2s;
	}
</style>
