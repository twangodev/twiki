<script lang="ts">
	import LinkLock from './LinkLock.svelte';
	import { collectionGroups, groupHeadingIds } from '$lib/course-navigation';
	import type { CourseListing, IndexEntry } from '$lib/types';

	const { listing, html = '' }: { listing: CourseListing; html?: string } = $props();
	const lectureDate = new Intl.DateTimeFormat('en-US', {
		month: 'short',
		day: 'numeric',
		timeZone: 'UTC'
	});

	function href(slug: string) {
		return '/' + slug.replace(/\/$/, '').split('/').map(encodeURIComponent).join('/');
	}
</script>

{#snippet entryDetails(entry: IndexEntry & { navTitle?: string }, date?: string)}
	<div class="flex items-baseline justify-between gap-3">
		<a class="internal text-base/6 font-semibold hover:underline" href={href(entry.slug)}>
			{entry.navTitle ?? entry.title}{#if entry.locked}<LinkLock />{/if}
		</a>
		{#if date}
			<time class="shrink-0 text-sm text-text/75 tabular-nums" datetime={date}>
				{lectureDate.format(new Date(date))}
			</time>
		{/if}
	</div>
	{#if entry.description}
		<div class="mt-0.5 text-sm/5 text-text/75">{entry.description}</div>
	{/if}
{/snippet}

{#snippet entryList(entries: IndexEntry[], label: string)}
	<ul class="not-prose m-0 list-none divide-y divide-border p-0" aria-label={label}>
		{#each entries as entry (entry.slug)}
			<li class="py-3">
				{@render entryDetails(entry)}
			</li>
		{/each}
	</ul>
{/snippet}

{#if listing.kind === 'lectures'}
	{#if listing.entries.length}
		<table class="not-prose w-full text-left" aria-label="Lectures">
			<thead>
				<tr>
					<th scope="col"><span class="sr-only">Lecture</span></th>
					<th scope="col"><span class="sr-only">Title and topics</span></th>
				</tr>
			</thead>
			<tbody class="divide-y divide-border border-y border-border">
				{#each listing.entries as lecture (lecture.slug)}
					<tr>
						<th
							scope="row"
							class="py-3.5 pr-4 text-right align-top text-sm/6 font-normal whitespace-nowrap text-text/75 tabular-nums"
						>
							{lecture.number}
						</th>
						<td class="w-full py-3.5 align-top">
							{@render entryDetails(lecture, lecture.date)}
							{#if lecture.tags?.length}
								<div class="mt-2 flex flex-wrap gap-1.5">
									{#each lecture.tags as tag (tag)}
										<a
											class="rounded-md bg-surface px-2 py-0.5 text-xs/5 text-text/80 hover:underline"
											href={href('tags/' + tag)}
											rel="tag"
										>
											#{tag}
										</a>
									{/each}
								</div>
							{/if}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}
{:else if listing.kind === 'collection'}
	{@const groups = collectionGroups(listing.entries)}
	{@const ids = groupHeadingIds(html, groups.keys())}
	{#each groups as [group, entries] (group)}
		{#if group}
			<h2 id={ids.get(group)}>{group}</h2>
		{/if}
		{@render entryList(entries, group ?? 'Collection')}
	{/each}
{:else}
	{#if listing.term}
		<p class="text-sm text-text/75">{listing.term}</p>
	{/if}
	{#if listing.entries.length}
		{@render entryList(listing.entries, 'Course sections')}
	{/if}
{/if}

<style>
	.internal {
		color: color-mix(in srgb, var(--color-accent) 80%, var(--color-text));
	}
</style>
