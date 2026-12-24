<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { formatDate } from '#lib/utils/format.ts';
	import { tooltip } from '#lib/actions/tooltip.ts';
	import ContentCard from '#lib/components/layouts/ContentCard.svelte';
	import { InfoIcon } from '@lucide/svelte';
	import { timeAgo } from '#lib/utils/time.ts';

	let { registered, lastLogin }: { registered: string | null; lastLogin: string | null } = $props();

	let formattedRegistered = $derived(registered ? formatDate(registered) : m.not_available());
	let formattedLastLogin = $derived(lastLogin ? timeAgo(lastLogin) : m.not_available());
</script>

<ContentCard sx="!p-2.5 flex flex-col gap-2.5">
	<div class="flex items-center gap-3.5">
		<InfoIcon class="size-8" />
		<h1 class="font-bold text-lg">{m.user_info()}</h1>
	</div>
	<div class="user-info flex flex-col justify-center w-full px-2">
		<table class="w-full text-sm max-w-100">
			<tbody>
				<tr>
					<td class="pb-1 text-left">{m.registered()}</td>
					<td class="pb-1 text-right font-bold" use:tooltip={{ text: registered }}>
						{formattedRegistered}
					</td>
				</tr>
				<tr>
					<td class="pb-1 text-left">{m.last_login()}</td>
					<td class="pb-1 text-right font-bold" use:tooltip={{ text: lastLogin }}>
						{formattedLastLogin}
					</td>
				</tr>
			</tbody>
		</table>
	</div>
</ContentCard>
