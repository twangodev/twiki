<script lang="ts">
	import { getContext, onMount, tick } from 'svelte';
	import { page } from '$app/state';
	import { Spring, prefersReducedMotion } from 'svelte/motion';
	import Maximize2 from '@lucide/svelte/icons/maximize-2';
	import Network from '@lucide/svelte/icons/network';
	import X from '@lucide/svelte/icons/x';
	import {
		addToVisited,
		graphNodeFolder,
		idForRoute,
		loadGraph,
		onGraphInvalidated,
		localGraphConfig,
		type GraphData
	} from './graph-data';
	import GraphView from './GraphView.svelte';
	import IconButton from '../ui/IconButton.svelte';

	const getContentVersion = getContext<() => string>('twiki:content-version') ?? (() => 'local');
	const contentVersion = $derived(getContentVersion());
	let revision = $state(0);
	let data = $state<GraphData | null>(null);
	let requested = $state(false);
	let failed = $state(false);
	let renderReady = $state(false);
	let expanded = $state(false);
	let closing = $state(false);
	let wide = $state(false);
	const scopes = ['local', 'global'] as const;
	type GraphScope = (typeof scopes)[number];
	let selectedScope = $state<GraphScope>('local');
	let twoHops = $state(true);
	const localConfig = $derived(
		expanded && !twoHops ? { ...localGraphConfig, depth: 1 } : localGraphConfig
	);
	let dialog: HTMLDialogElement;
	let slot: HTMLDivElement;
	let opener: HTMLElement | null = null;
	const bounds = new Spring(
		{ x: 0, y: 0, width: 0, height: 0 },
		{ stiffness: 0.16, damping: 0.85, precision: 0.5 }
	);
	const currentId = $derived(data ? idForRoute(page.url.pathname, data) : undefined);
	const mode = $derived(expanded && data && !currentId ? 'global' : selectedScope);
	const currentNote = $derived(data?.nodes.find((node) => node.id === currentId));
	const currentFolder = $derived(currentNote && (graphNodeFolder(currentNote) || '/'));
	function homeBounds() {
		const rect = slot.getBoundingClientRect();
		return wide
			? { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
			: { x: innerWidth / 2, y: innerHeight / 2, width: 1, height: 1 };
	}
	async function openGraph(scope: GraphScope) {
		if (expanded) return;
		opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		const initialBounds = homeBounds();
		expanded = true;
		selectedScope = scope;
		if (failed) revision++;
		requested = true;
		await bounds.set(initialBounds, { instant: true });
		await tick();
		if (!expanded || closing) return;
		dialog.showModal();
		void bounds.set(
			{ x: 0, y: 0, width: innerWidth, height: innerHeight },
			{ instant: prefersReducedMotion.current }
		);
	}
	async function closeGraph() {
		if (!expanded || closing) return;
		closing = true;
		await bounds.set(homeBounds(), { instant: prefersReducedMotion.current }).catch(() => {});
		dialog.close();
		expanded = false;
		closing = false;
		selectedScope = 'local';
		await tick();
		opener?.focus({ preventScroll: true });
	}
	onMount(() => {
		const breakpoint = getComputedStyle(document.documentElement)
			.getPropertyValue('--breakpoint-rail')
			.trim();
		const media = window.matchMedia(`(width >= ${breakpoint})`);
		const updateWidth = () => (wide = media.matches);
		const resize = () => {
			if (expanded)
				void bounds.set(
					closing ? homeBounds() : { x: 0, y: 0, width: innerWidth, height: innerHeight },
					{ instant: true }
				);
		};
		updateWidth();
		const observer = new IntersectionObserver(([entry]) => {
			if (entry.isIntersecting && media.matches) {
				requested = true;
				observer.disconnect();
			}
		});
		observer.observe(slot);
		media.addEventListener('change', updateWidth);
		window.addEventListener('resize', resize);
		const unsubscribe = onGraphInvalidated(() => revision++);
		return () => {
			observer.disconnect();
			unsubscribe();
			media.removeEventListener('change', updateWidth);
			window.removeEventListener('resize', resize);
		};
	});
	$effect(() => {
		if (!requested) return;
		const version = contentVersion;
		void revision;
		let cancelled = false;
		data = null;
		failed = false;
		renderReady = false;
		void loadGraph(fetch, version).then(
			(graph) => {
				if (!cancelled) data = graph;
			},
			() => {
				if (!cancelled) failed = true;
			}
		);
		return () => {
			cancelled = true;
		};
	});
	$effect(() => {
		if (currentId) addToVisited(currentId);
	});
	$effect(() => {
		if (!expanded) return;
		const previous = document.documentElement.style.overflow;
		document.documentElement.style.overflow = 'hidden';
		return () => {
			document.documentElement.style.overflow = previous;
		};
	});
	function onKeydown(event: KeyboardEvent) {
		if (event.key === 'g' && (event.ctrlKey || event.metaKey) && !event.shiftKey) {
			event.preventDefault();
			void (expanded ? closeGraph() : openGraph(wide ? 'local' : 'global'));
		}
	}
</script>

<svelte:window onkeydown={onKeydown} />

<div class="doc-compact-graph">
	<div class="flex gap-2">
		{#each scopes as scope}
			<button
				type="button"
				class="cursor-pointer rounded-md border border-border px-3 py-1.5 text-sm hover:bg-surface disabled:opacity-50"
				disabled={scope === 'local' && data !== null && !currentId}
				onclick={() => openGraph(scope)}>Open {scope} graph</button
			>
		{/each}
	</div>
</div>
<section
	class="graph-panel min-w-0 shrink-0"
	class:expanded
	class:compact={!wide}
	aria-label="Graph view"
>
	<div class="relative h-(--graph-preview-height)" data-graph-outer bind:this={slot}>
		<dialog
			bind:this={dialog}
			class:expanded
			class:closing
			role={expanded ? 'dialog' : 'group'}
			aria-label="Graph canvas"
			oncancel={(event) => {
				event.preventDefault();
				void closeGraph();
			}}
			style={expanded
				? `left:${bounds.current.x}px;top:${bounds.current.y}px;width:${bounds.current.width}px;height:${bounds.current.height}px`
				: undefined}
		>
			{#if failed}
				<p class="status">Graph unavailable.</p>
			{:else if data && (currentId || mode === 'global') && (wide || expanded)}
				<GraphView
					{data}
					{currentId}
					scope={mode}
					config={localConfig}
					{expanded}
					onready={() => (renderReady = true)}
					onerror={() => (failed = true)}
					onnavigate={() => {
						dialog.close();
						expanded = false;
						closing = false;
						selectedScope = 'local';
					}}
				/>
				{#if !renderReady}<div
						class="status pointer-events-none absolute inset-0"
						aria-hidden="true"
					>
						<span class="size-5 animate-pulse rounded-full bg-subtle"></span>
					</div>{/if}
			{:else}<p class="status">{data ? 'This page is not in the graph.' : 'Loading graph…'}</p>{/if}
			<div
				class="graph-heading pointer-events-none absolute top-1 left-1 max-w-[calc(100%-4rem)] rounded bg-bg/80 px-1.5 py-1 text-xs text-muted"
			>
				<h3 class="m-0 text-xs font-medium">
					{expanded ? (mode === 'local' ? 'Local graph' : 'Global graph') : 'Graph View'}
				</h3>
				{#if mode === 'local' && currentFolder}
					<div class="truncate" title={currentFolder}>{currentFolder}</div>
				{:else if mode === 'global'}
					<div class="flex flex-wrap items-center gap-x-3 gap-y-1">
						<span class="inline-flex items-center gap-1.5">
							<span aria-hidden="true" class="size-2 rounded-full border-[1.5px] border-current"
							></span>
							Subfolder
						</span>
						<span class="inline-flex items-center gap-1.5">
							<span aria-hidden="true" class="w-4 border-t-[3px] border-accent"></span>
							Parent
						</span>
						<span class="inline-flex items-center gap-1.5">
							<span aria-hidden="true" class="w-4 border-t-2 border-dashed"></span>
							Children
						</span>
					</div>
				{/if}
			</div>
			{#if expanded}
				<div class="graph-modes" aria-label="Graph scope">
					<button
						aria-pressed={mode === 'local'}
						disabled={!currentId || closing}
						onclick={() => (selectedScope = 'local')}>Local</button
					>
					<button
						aria-pressed={mode === 'global'}
						disabled={closing}
						onclick={() => (selectedScope = 'global')}>Global</button
					>
				</div>
				{#if mode === 'local'}
					<label class="graph-option">
						<input type="checkbox" bind:checked={twoHops} /> Two hops
					</label>
				{/if}
			{/if}
			{#if wide}
				<IconButton
					class={['absolute top-1 right-8 size-6 rounded', expanded && 'hidden']}
					aria-label="Open global graph"
					title="Open global graph"
					onclick={() => openGraph('global')}
				>
					<Network size={14} />
				</IconButton>
			{/if}
			<IconButton
				class="graph-expand absolute top-1 right-1 size-6 rounded"
				aria-label={expanded ? 'Close' : 'Expand graph'}
				title={expanded ? 'Close graph (Escape)' : 'Expand graph'}
				disabled={closing}
				onclick={() => (expanded ? closeGraph() : openGraph('local'))}
			>
				{#if expanded}<X size={16} />{:else}<Maximize2 size={14} />{/if}
			</IconButton>
		</dialog>
	</div>
</section>

<style>
	dialog {
		display: block;
		position: relative;
		inset: auto;
		margin: 0;
		padding: 0;
		width: 100%;
		height: var(--graph-preview-height);
		max-width: none;
		max-height: none;
		border: 0;
		overflow: hidden;
		color: var(--color-text);
		background: var(--color-bg);
	}
	dialog.expanded {
		position: fixed;
	}
	dialog.expanded .graph-heading {
		top: auto;
		bottom: 0.5rem;
		max-width: calc(100% - 7rem);
	}
	.graph-option {
		position: absolute;
		bottom: 0.5rem;
		right: 0.5rem;
		display: flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.25rem 0.5rem;
		background: var(--color-bg);
		border-radius: 0.375rem;
		font-size: 0.875rem;
	}
	dialog::backdrop {
		background: rgb(0 0 0 / 0.35);
		animation: backdrop-in 180ms ease-out;
	}
	dialog.closing::backdrop {
		opacity: 0;
		transition: opacity 180ms;
	}
	.status {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 100%;
		font-size: 0.75rem;
		color: var(--color-muted);
	}
	.graph-modes {
		position: absolute;
		top: 0.5rem;
		left: 50%;
		transform: translateX(-50%);
		display: flex;
		padding: 0.125rem;
		border: 1px solid var(--color-border);
		border-radius: 0.375rem;
		background: var(--color-bg);
	}
	.graph-modes button {
		padding: 0.25rem 0.75rem;
		border-radius: 0.25rem;
		font-size: 0.75rem;
		cursor: pointer;
	}
	.graph-modes button[aria-pressed='true'] {
		background: var(--color-surface);
		color: var(--color-accent);
	}
	.graph-modes button:focus-visible {
		outline: 2px solid var(--color-accent);
	}
	@keyframes backdrop-in {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}
	.graph-panel.compact.expanded {
		display: block;
		height: 0;
	}
	@media (prefers-reduced-motion: reduce) {
		dialog::backdrop {
			animation: none;
			transition: none;
		}
	}
</style>
