<script lang="ts">
	import 'katex/dist/katex.min.css';
	import './layout.css';
	import { onMount, setContext, type Snippet } from 'svelte';
	import { dev } from '$app/environment';
	import { invalidate, invalidateAll } from '$app/navigation';
	import { mode, ModeWatcher } from 'mode-watcher';
	import { Toaster } from 'svelte-sonner';
	import { site } from '$lib/config';
	import { copyMath } from '$lib/components/doc/copy-math';
	import { defaultFileIcons, type FileIconContext, type FileIconTheme } from '$lib/file-icons';
	import { invalidateGraph } from '$lib/components/graph/graph-data';
	import DocShell from '$lib/components/doc/DocShell.svelte';
	import type { LayoutData } from './$types';

	interface Props {
		children: Snippet;
		data: LayoutData;
	}

	const { children, data }: Props = $props();
	const navigation = $derived(data.navigation ?? { courses: [], workspaceLinks: [] });
	const contentVersion = $derived(`${data.edition}:${data.contentVersion}`);
	let iconRevision = $state(0);
	const iconVersion = $derived(`${contentVersion}:${data.scopeKey}:${iconRevision}`);
	let icons = $state.raw<{ version: string; theme: FileIconTheme }>();
	let request: { version: string } | undefined;
	setContext<FileIconContext>('wisconsin-file-icons', {
		theme: () => (icons?.version === iconVersion ? icons.theme : defaultFileIcons),
		load: () => {
			if (request?.version === iconVersion) return;
			const current = { version: iconVersion };
			request = current;
			void fetch('/file-icons.json')
				.then((response) => {
					if (!response.ok) throw new Error('File icons unavailable');
					return response.json() as Promise<FileIconTheme>;
				})
				.then((theme) => {
					if (request === current) icons = { version: current.version, theme };
				})
				.catch(() => {
					if (request === current) request = undefined;
				});
		}
	});
	setContext('twiki:content-version', () => contentVersion);

	onMount(() => {
		if (dev) return;
		void import('$lib/analytics')
			.then(({ initializeAnalytics }) => initializeAnalytics())
			.catch((error) => console.warn('Failed to initialize analytics', error));
	});

	if (import.meta.hot) {
		const refreshContent = ({
			recovered,
			layoutChanged,
			graphChanged
		}: {
			recovered: boolean;
			layoutChanged?: boolean;
			graphChanged?: boolean;
		}) => {
			if (recovered || graphChanged !== false) invalidateGraph();
			if (recovered || layoutChanged !== false) iconRevision++;
			if (recovered) document.querySelector('vite-error-overlay')?.remove();
			void (recovered || layoutChanged !== false ? invalidateAll() : invalidate('twiki:content'));
		};
		import.meta.hot.on('wisconsin:content', refreshContent);
		import.meta.hot.dispose(() => import.meta.hot?.off('wisconsin:content', refreshContent));
	}
</script>

<svelte:document oncopy={copyMath} />

<svelte:head>
	<link rel="icon" type="image/x-icon" href="/favicon.ico" />
	<link
		rel="alternate"
		type="application/rss+xml"
		title={`${site.title} — recent notes`}
		href="/index.xml"
	/>
</svelte:head>
<ModeWatcher defaultMode="system" />

<DocShell {navigation}>
	{@render children()}
</DocShell>

<Toaster
	theme={mode.current ?? 'light'}
	class="print:hidden"
	style="--normal-bg: var(--color-bg); --normal-text: var(--color-text); --normal-border: var(--color-border);"
	closeButton
/>
