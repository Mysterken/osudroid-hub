<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { localHref } from '#lib/utils/localHref.ts';
	import { page } from '$app/state';
	import { getLocale } from '#lib/paraglide/runtime.js';

	const LANGUAGES = [
		{ locale: 'en', name: 'English' },
		{ locale: 'fr', name: 'Français' }
	] as const;
	const year = new Date().getFullYear();
</script>

<footer
	class="flex flex-col items-center gap-2 border-t border-[#3C3C3C] bg-[#1E1E1E] px-3 py-5 text-xs text-gray-400 tablet-sm:text-[13px]"
>
	<div class="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 tablet-sm:gap-x-6">
		<a
			href="https://github.com/Mysterken/osudroid-hub"
			target="_blank"
			rel="noopener noreferrer"
			class="transition-colors hover:text-white"
		>
			{m.view_on_github()}
		</a>
		<a href={localHref('/changelog')} class="transition-colors hover:text-white">{m.changelog()}</a>
		<nav aria-label={m.language()} class="flex gap-1">
			{#each LANGUAGES as { locale, name }, i (locale)}
				{#if i > 0}<span aria-hidden="true">/</span>{/if}
				<!-- A full page load, because the language is fixed for the lifetime of a page -->
				<a
					href={localHref(`${page.url.pathname as `/${string}`}${page.url.search}`, locale)}
					hreflang={locale}
					lang={locale}
					aria-current={locale === getLocale() ? 'true' : undefined}
					data-sveltekit-reload
					class="transition-colors hover:text-white {locale === getLocale()
						? 'font-semibold text-gray-200'
						: ''}"
				>
					{name}
				</a>
			{/each}
		</nav>
	</div>
	<p>&copy; {year} osudroid-hub.</p>
</footer>
