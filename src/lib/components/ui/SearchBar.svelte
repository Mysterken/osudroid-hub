<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { ChevronDownIcon, LoaderCircle, Search } from '@lucide/svelte';
	import { page } from '$app/state';
	import { localHref } from '#lib/utils/localHref.ts';
	import { goto } from '$app/navigation';
	import { MediaQuery } from 'svelte/reactivity';
	import { toaster } from '#lib/utils/toaster.ts';

	let searchQuery = $state('');
	// On a beatmap's page the next search is most likely for another one
	let searchMode = $derived<'user' | 'beatmap'>(
		page.route.id?.startsWith('/leaderboard/beatmapsets') ? 'beatmap' : 'user'
	);
	let isSearching = $state(false);

	// What a beatmap can be found by only fits in a wide field
	const narrow = new MediaQuery('width < 80rem');
	const placeholder = $derived(
		searchMode === 'user'
			? m.search_player_hint()
			: narrow.current
				? m.search_beatmap_hint()
				: m.search_beatmap_placeholder()
	);

	const SET_MAP_REGEX = /beatmapsets\/(\d+)(?:#(?:osu|taiko|catch|mania)\/(\d+))?/;
	const MAP_REGEX = /\/(?:b|beatmaps)\/(\d+)/;
	const OLD_MAP_REGEX = /[?&]b=(\d+)/;
	const NUMBER_REGEX = /^\d+$/;
	const HASH_REGEX = /^[a-fA-F0-9]{32}$/i;

	// Smart parser to handle various osu! link formats + checksum hash
	function parseBeatmapInput(input: string) {
		let mapId: string | null = null;
		let setId: string | null = null;
		let hash: string | null = null;

		const trimmed = input.trim();

		if (SET_MAP_REGEX.test(trimmed)) {
			const match = trimmed.match(SET_MAP_REGEX);
			setId = match![1];
			mapId = match![2] || null;
		} else if (MAP_REGEX.test(trimmed)) {
			mapId = trimmed.match(MAP_REGEX)![1];
		} else if (OLD_MAP_REGEX.test(trimmed)) {
			mapId = trimmed.match(OLD_MAP_REGEX)![1];
		} else if (NUMBER_REGEX.test(trimmed)) {
			// If just a number is pasted, assume it's a specific Beatmap ID (most common)
			mapId = trimmed;
		} else if (HASH_REGEX.test(trimmed)) {
			hash = trimmed.toLowerCase();
		}

		return { mapId, setId, hash };
	}

	async function resolveBeatmapUrl(input: string) {
		const { mapId, setId, hash } = parseBeatmapInput(input);

		if (!mapId && !setId && !hash) {
			throw new Error(m.search_error_invalid_beatmap());
		}

		// Route 1: Hash Resolution
		if (hash) {
			return resolveFromHash(hash);
		}

		// Route 2: Missing Set ID (Fetch parent set)
		if (mapId && !setId) {
			return { setId: await fetchSetIdFromMapId(mapId), mapId };
		}

		// Route 3: Missing Map ID (Default to first difficulty)
		if (setId && !mapId) {
			return { setId, mapId: await fetchFirstMapIdFromSet(setId) };
		}

		// Route 4: We already have both IDs perfectly parsed
		return { setId, mapId };
	}

	async function resolveFromHash(hash: string) {
		try {
			const res = await fetch(`/api/beatmaps/${hash}`);
			if (res.ok) {
				const data = await res.json();
				return {
					setId: String(data.beatmapset_id ?? 0),
					mapId: String(data.id ?? hash)
				};
			}
		} catch (err) {
			console.warn('API unreachable, falling back to local hash routing.', err);
		}

		// Client-Side Safety Net
		return { setId: '0', mapId: hash };
	}

	async function fetchSetIdFromMapId(mapId: string): Promise<string> {
		const res = await fetch(`/api/beatmaps/${mapId}`);
		if (!res.ok) throw new Error(m.search_error_beatmap_not_found());

		const data = await res.json();
		return String(data.beatmapset_id);
	}

	async function fetchFirstMapIdFromSet(setId: string): Promise<string> {
		const res = await fetch(`/api/beatmapset/${setId}`);
		if (!res.ok) throw new Error(m.search_error_beatmapset_not_found());

		const data = await res.json();
		if (data.beatmaps && data.beatmaps.length > 0) {
			return String(data.beatmaps[0].id);
		}

		throw new Error(m.search_error_beatmapset_empty());
	}

	async function handleSearch(event: KeyboardEvent) {
		if (event.key === 'Enter' && searchQuery.trim() !== '' && !isSearching) {
			isSearching = true;
			try {
				const query = searchQuery.trim();

				if (searchMode === 'user') {
					const username = encodeURIComponent(query);
					const response = await fetch(`/api/users/search/${username}`);

					if (!response.ok) {
						await goto(localHref('/users/not-found'));
						return;
					}

					const userData = await response.json();
					sessionStorage.setItem(`user_${userData.UserId}`, JSON.stringify(userData));
					await goto(localHref(`/users/${userData.UserId}`));
				} else if (searchMode === 'beatmap') {
					// Handle the robust beatmap resolution
					const { setId, mapId } = await resolveBeatmapUrl(query);
					await goto(localHref(`/leaderboard/beatmapsets/${setId}/${mapId}`));
				}
			} catch (error) {
				console.error('Search error:', error);
				toaster.error({
					title: m.search_error_title(),
					description: error instanceof Error ? error.message : m.search_error_generic()
				});
			} finally {
				isSearching = false;
			}
		}
	}
</script>

<div
	class="focus-group flex h-9 min-w-0 grow items-center gap-2 rounded-[10px] border border-[#3C3C3C] bg-[#2A2A2A] pl-3 pr-1 tablet-sm:gap-3"
>
	<span class="shrink-0 text-gray-400" aria-hidden="true">
		{#if isSearching}
			<LoaderCircle size={16} class="animate-spin" />
		{:else}
			<Search size={16} />
		{/if}
	</span>

	<input
		class="h-full w-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[13px] text-white outline-none placeholder:text-gray-400 tablet-sm:text-sm"
		type="search"
		enterkeyhint="search"
		aria-label={m.search_input_label()}
		{placeholder}
		bind:value={searchQuery}
		onkeydown={handleSearch}
		disabled={isSearching}
	/>

	<div class="relative flex h-7 shrink-0 items-center rounded-md bg-[#3C3C3C]">
		<select
			bind:value={searchMode}
			aria-label={m.search_mode_label()}
			class="h-full cursor-pointer appearance-none rounded-md border-0 bg-transparent bg-none py-0 pl-2.5 pr-7 text-xs font-semibold text-gray-100 tablet-sm:text-[13px]"
		>
			<option value="user" class="bg-[#2A2A2A]">{m.player()}</option>
			<option value="beatmap" class="bg-[#2A2A2A]">{m.beatmap()}</option>
		</select>
		<ChevronDownIcon size={14} class="pointer-events-none absolute right-2 text-gray-300" />
	</div>
</div>
