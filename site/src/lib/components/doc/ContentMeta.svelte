<script lang="ts">
	import PublicationBadge from './PublicationBadge.svelte';
	import { formatPageDate } from '$lib/page-listings.js';
	import type { PagePublication } from '$lib/types';
	import type { ContentAuthor } from '$lib/metadata';

	interface Props {
		modified?: string;
		published?: string;
		author?: ContentAuthor;
		curated?: boolean;
		/** Reading time in minutes. */
		readingTime?: number;
		publication?: PagePublication;
	}

	const {
		modified,
		published,
		author,
		curated = false,
		readingTime,
		publication
	}: Props = $props();
</script>

{#if modified || readingTime || publication}
	<p class="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem] text-muted">
		{#if author}
			<span
				>{curated ? 'Curated by' : 'By'}
				{#if author.url}<a href={author.url} rel="author">{author.name}</a>{:else}{author.name}{/if}
			</span>
		{/if}
		{#if published}
			<span>Published: <time datetime={published}>{formatPageDate(published)}</time></span>
		{/if}
		{#if modified}
			<span>Last modified: <time datetime={modified}>{formatPageDate(modified)}</time></span>
		{/if}
		{#if modified && readingTime}<span aria-hidden="true"> · </span>{/if}
		{#if readingTime}<span>{readingTime} min read</span>{/if}
		{#if publication}<PublicationBadge {publication} />{/if}
	</p>
{/if}
