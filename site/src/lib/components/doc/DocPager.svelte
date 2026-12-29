<script lang="ts">
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import type { NavigationView } from '$lib/server/navigation';
	import { cn } from '$lib/utils';
	import PageLogo from './PageLogo.svelte';

	const { previousPage, nextPage }: Pick<NavigationView, 'previousPage' | 'nextPage'> = $props();

	const linkClass =
		'group flex min-h-16 items-center gap-3 rounded-md border border-border px-4 py-3 no-underline transition-colors hover:border-accent hover:bg-surface focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none';
	const labelClass = 'block text-xs font-semibold uppercase text-muted';
	const titleClass = 'block text-sm font-semibold leading-snug text-text group-hover:text-accent';
</script>

{#if previousPage || nextPage}
	<nav
		class="mt-8 grid grid-cols-2 gap-3 border-t border-border pt-4 max-[640px]:grid-cols-1"
		aria-label="Page navigation"
	>
		{#if previousPage}
			<a class={linkClass} href={previousPage.route}>
				<ChevronLeft class="size-5 shrink-0 text-muted transition-colors group-hover:text-accent" />
				<span class="min-w-0">
					<span class={labelClass}>Previous</span>
					<span class={titleClass}><PageLogo logo={previousPage.logo} />{previousPage.title}</span>
				</span>
			</a>
		{:else}
			<div class="max-[640px]:hidden" aria-hidden="true"></div>
		{/if}

		{#if nextPage}
			<a class={cn(linkClass, 'justify-end text-right')} href={nextPage.route}>
				<span class="min-w-0">
					<span class={labelClass}>Next</span>
					<span class={titleClass}><PageLogo logo={nextPage.logo} />{nextPage.title}</span>
				</span>
				<ChevronRight
					class="size-5 shrink-0 text-muted transition-colors group-hover:text-accent"
				/>
			</a>
		{:else}
			<div class="max-[640px]:hidden" aria-hidden="true"></div>
		{/if}
	</nav>
{/if}
