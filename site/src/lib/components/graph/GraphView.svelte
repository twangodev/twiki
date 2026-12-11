<script lang="ts">
	import type { ClassValue } from 'svelte/elements';
	import { goto } from '$app/navigation';
	import { cn } from '$lib/utils';
	import { hrefForId, type GraphConfig, type GraphData } from './graph-data';

	interface Props {
		data: GraphData;
		currentId?: string;
		scope: 'local' | 'global';
		config: GraphConfig;
		expanded?: boolean;
		class?: ClassValue;
		/** Called when a node navigation starts (lets the expanded view close). */
		onnavigate?: () => void;
		/** Called after the selected view has rendered. */
		onready?: () => void;
		/** Called when the renderer cannot initialize. */
		onerror?: (error: unknown) => void;
	}

	const {
		data,
		currentId,
		scope,
		config,
		expanded = false,
		class: className,
		onnavigate,
		onready,
		onerror
	}: Props = $props();

	let container = $state<HTMLDivElement | null>(null);

	// Quartz re-renders the graph on its `themechange` event; the equivalent
	// here is watching the .dark class flip on <html> (mode-watcher toggles it).
	let themeTick = $state(0);
	$effect(() => {
		const observer = new MutationObserver(() => themeTick++);
		observer.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ['class']
		});
		return () => observer.disconnect();
	});

	$effect(() => {
		if (scope === 'local') void themeTick;
		const el = container;
		const graph = data;
		const id = currentId;
		const mode = scope;
		const localConfig = config;
		if (!el) return;

		let cancelled = false;
		let cleanup: (() => void) | undefined;
		const navigate = (noteId: string) => {
			onnavigate?.();
			void goto(hrefForId(noteId));
		};
		async function mount(host: HTMLDivElement) {
			if (mode === 'global') {
				const { renderFolderTree } = await import('./render-folder-tree');
				if (cancelled) return;
				cleanup = await renderFolderTree(host, graph.nodes, id, navigate);
			} else {
				const { renderGraph } = await import('./render-graph');
				if (cancelled) return;
				cleanup = await renderGraph(host, graph, id, localConfig, navigate);
			}
			if (cancelled) cleanup();
			else onready?.();
		}
		void mount(el).catch((error: unknown) => {
			if (!cancelled) {
				console.error('Graph renderer failed', error);
				onerror?.(error);
			}
		});
		return () => {
			cancelled = true;
			cleanup?.();
		};
	});
</script>

{#key scope}
	<div
		bind:this={container}
		data-expanded={expanded}
		class={cn('h-full w-full overflow-hidden', className)}
		role={scope === 'global' ? 'group' : 'img'}
		aria-label={scope === 'global' ? 'Vault folder tree' : 'Knowledge graph'}
	></div>
{/key}
