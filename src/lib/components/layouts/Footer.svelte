<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import githubIcon from '#lib/assets/icons/github.svg';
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
	class="
		bg-[#2A2A2A]
		text-gray-400 text-sm
		flex flex-col items-center justify-center
		py-4
		border-t border-[#3C3C3C]
	"
>
	<p>&copy; {year} osudroid-hub.</p>

	<div class="flex flex-row mt-2 gap-6 tablet-sm:gap-10">
		<a
			href="https://github.com/Mysterken/osudroid-hub"
			target="_blank"
			rel="noopener noreferrer"
			class="flex items-center gap-1 text-blue-400 hover:underline hover:text-blue-300"
		>
			<img src={githubIcon} class="size-4 invert" alt={m.github_icon_alt()} />
			<span>{m.view_on_github()}</span>
		</a>
		<a
			href={localHref('/changelog')}
			class="flex items-center gap-1 text-gray-400 hover:text-white transition-colors"
		>
			<span>{m.changelog()}</span>
		</a>
	</div>
	<nav aria-label={m.language()} class="flex mt-2 gap-4 text-xs">
		{#each LANGUAGES as { locale, name } (locale)}
			<!-- A full page load, because the language is fixed for the lifetime of a page -->
			<a
				href={localHref(`${page.url.pathname as `/${string}`}${page.url.search}`, locale)}
				hreflang={locale}
				lang={locale}
				aria-current={locale === getLocale() ? 'true' : undefined}
				data-sveltekit-reload
				class="hover:text-white transition-colors {locale === getLocale()
					? 'text-white font-semibold'
					: ''}"
			>
				{name}
			</a>
		{/each}
	</nav>
</footer>
