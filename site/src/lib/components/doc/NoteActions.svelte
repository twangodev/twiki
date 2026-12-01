<script lang="ts">
	import Copy from '@lucide/svelte/icons/copy';
	import FileText from '@lucide/svelte/icons/file-text';
	import Printer from '@lucide/svelte/icons/printer';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import List from '@lucide/svelte/icons/list';
	import { tick } from 'svelte';
	import { toast } from 'svelte-sonner';
	import { textExportUrl } from '$lib/text-exports';
	import type { NoteProperty } from '$lib/types';
	import { prepareDiagramsForPrint } from '$lib/components/embeds/mermaid';
	import NoteProperties from './NoteProperties.svelte';
	import PasteIntoChat from './PasteIntoChat.svelte';

	let {
		slug,
		clipboardMarkdown,
		publicNoteUrl,
		properties
	}: {
		slug: string;
		clipboardMarkdown?: string;
		publicNoteUrl?: string;
		properties?: NoteProperty[];
	} = $props();
	const propertiesId = $props.id();
	let propertiesOpen = $state(false);
	let copyState = $state<'ready' | 'copying' | 'manual'>('ready');
	let manualCopy = $state<HTMLTextAreaElement>();
	let printing = $state(false);

	const actionClass =
		'inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs text-muted no-underline hover:bg-surface hover:text-text focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50';

	async function copyNote() {
		if (clipboardMarkdown === undefined || copyState === 'copying') return;
		const copyToastOptions = {
			id: 'copy-note',
			description: PasteIntoChat,
			componentProps: { publicNoteUrl },
			duration: 10_000
		};
		copyState = 'copying';
		try {
			await navigator.clipboard.writeText(clipboardMarkdown);
		} catch {
			copyState = 'manual';
			toast.error('Clipboard unavailable. Copy the selected Markdown.', copyToastOptions);
			await tick();
			manualCopy?.focus();
			manualCopy?.select();
			return;
		}
		copyState = 'ready';
		toast.success('Note copied', copyToastOptions);
	}

	async function printNote(event: MouseEvent) {
		const article = (event.currentTarget as HTMLElement).closest('article');
		if (!article || printing) return;
		printing = true;
		try {
			await Promise.all([
				document.fonts.ready,
				prepareDiagramsForPrint(article),
				...Array.from(article.querySelectorAll('img'), async (image) => {
					image.loading = 'eager';
					await image.decode().catch(() => {});
				})
			]);
			if (article.isConnected) window.print();
		} finally {
			printing = false;
		}
	}
</script>

<div class="note-actions not-prose mb-5" data-pagefind-ignore>
	<div class="flex flex-wrap items-center gap-2">
		{#if clipboardMarkdown !== undefined}
			<button
				type="button"
				class={actionClass}
				disabled={copyState === 'copying'}
				onclick={copyNote}
			>
				<Copy class="size-3.5" aria-hidden="true" />
				{copyState === 'copying' ? 'Copying…' : 'Copy note'}
			</button>
		{/if}
		<a class={actionClass} href={textExportUrl(slug)} data-sveltekit-reload data-no-popover="true">
			<FileText class="size-3.5" aria-hidden="true" />View Markdown
		</a>
		<button
			type="button"
			class={actionClass}
			title="Print this note or save it as a PDF"
			disabled={printing}
			onclick={printNote}
		>
			<Printer class="size-3.5" aria-hidden="true" />{printing ? 'Preparing…' : 'Print / PDF'}
		</button>
		{#if properties?.length}
			<button
				type="button"
				class={actionClass}
				aria-expanded={propertiesOpen}
				aria-controls={propertiesId}
				onclick={() => (propertiesOpen = !propertiesOpen)}
			>
				<List class="size-3.5" aria-hidden="true" />Properties
				<ChevronDown class="size-3 {propertiesOpen ? 'rotate-180' : ''}" aria-hidden="true" />
			</button>
		{/if}
	</div>

	{#if properties?.length}
		<div id={propertiesId} hidden={!propertiesOpen} class="min-w-0 px-2 text-xs">
			<NoteProperties {properties} />
		</div>
	{/if}

	{#if copyState === 'manual'}
		<textarea
			bind:this={manualCopy}
			class="mt-2 w-full rounded border border-border bg-surface p-2 font-mono text-xs"
			aria-label="Note Markdown"
			value={clipboardMarkdown}
			rows={6}
			readonly></textarea>
	{/if}
</div>
