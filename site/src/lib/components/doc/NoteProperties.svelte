<script lang="ts">
	import LinkLock from './LinkLock.svelte';
	import type { NoteProperty, NotePropertyValue } from '$lib/types';

	let { properties }: { properties: NoteProperty[] } = $props();

	function label(name: string): string {
		return name.replace(/[_-]+/g, ' ').replace(/^\p{Ll}/u, (letter) => letter.toUpperCase());
	}
</script>

{#snippet fieldList(fields: NoteProperty[], nested = false)}
	<dl class="m-0">
		{#each fields as field (field.name)}
			<div
				class="grid min-w-0 gap-x-3 py-0.5 {nested
					? 'sm:grid-cols-[minmax(0,5rem)_minmax(0,1fr)]'
					: 'grid-cols-[5.5rem_minmax(0,1fr)]'}"
			>
				<dt class="m-0 break-words text-muted">{label(field.name)}</dt>
				<dd class="m-0 min-w-0 break-words">{@render value(field.value)}</dd>
			</div>
		{/each}
	</dl>
{/snippet}

{#snippet value(property: NotePropertyValue)}
	{#if property === null}
		<span class="text-muted">null</span>
	{:else if typeof property !== 'object'}
		<span class="whitespace-pre-wrap">{String(property)}</span>
	{:else if property.kind === 'link'}
		<a
			href={property.href}
			data-sveltekit-reload={property.isAsset}
			class="break-all underline decoration-border underline-offset-2 hover:decoration-current"
			>{property.label}{#if property.locked}<LinkLock />{/if}</a
		>
	{:else if property.kind === 'list'}
		{#if property.values.length === 1}
			{@render value(property.values[0])}
		{:else if property.values.length}
			<ul class="m-0 list-disc pl-4">
				{#each property.values as item}
					<li class="my-0 pl-0">{@render value(item)}</li>
				{/each}
			</ul>
		{:else}
			<span class="text-muted">[]</span>
		{/if}
	{:else if property.entries.length}
		{@render fieldList(property.entries, true)}
	{:else}
		<span class="text-muted">{'{}'}</span>
	{/if}
{/snippet}

{@render fieldList(properties)}
