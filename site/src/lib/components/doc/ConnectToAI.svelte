<script lang="ts">
	import { Dialog, Tabs } from 'bits-ui';
	import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';
	import Check from '@lucide/svelte/icons/check';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Copy from '@lucide/svelte/icons/copy';
	import Plug from '@lucide/svelte/icons/plug';
	import X from '@lucide/svelte/icons/x';
	import { site } from '$lib/config';

	const { serverUrl }: { serverUrl: string } = $props();
	const claudeUrl = $derived(
		'https://claude.ai/customize/connectors?' +
			new URLSearchParams({
				modal: 'add-custom-connector',
				connectorName: site.name,
				connectorUrl: serverUrl
			})
	);

	let address: HTMLTextAreaElement | undefined;
	let copyState = $state<'ready' | 'copied' | 'manual'>('ready');

	async function copyServerUrl() {
		try {
			await navigator.clipboard.writeText(serverUrl);
			copyState = 'copied';
		} catch {
			copyState = 'manual';
			address?.focus();
			address?.select();
		}
	}
</script>

<Dialog.Root onOpenChange={() => (copyState = 'ready')}>
	<Dialog.Trigger
		class="flex w-full shrink-0 cursor-pointer items-center gap-2 rounded-md border border-border px-2.5 py-2 text-sm font-medium text-text hover:bg-surface focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
	>
		<Plug class="size-4 text-accent" />
		Connect to AI
		<ChevronRight class="ml-auto size-4 text-muted" />
	</Dialog.Trigger>
	<Dialog.Portal>
		<Dialog.Overlay class="fixed inset-0 z-50 bg-black/40" />
		<Dialog.Content
			class="fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[min(30rem,calc(100%-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto overscroll-contain rounded-xl border border-border bg-bg p-5 text-sm text-text shadow-2xl sm:p-6"
		>
			<div class="flex items-center justify-between gap-3">
				<Dialog.Title class="text-xl font-bold tracking-tight">Connect to AI</Dialog.Title>
				<Dialog.Close
					aria-label="Close"
					class="-mr-1.5 grid size-8 cursor-pointer place-items-center rounded-md hover:bg-surface focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
				>
					<X size={18} />
				</Dialog.Close>
			</div>
			<Dialog.Description class="mt-1 leading-relaxed wrap-anywhere text-text/75">
				An app can search and read the notes you can access on {site.name}, including private notes.
				It cannot edit them.
			</Dialog.Description>

			<Tabs.Root value="ChatGPT" onValueChange={() => (copyState = 'ready')} class="mt-4">
				<Tabs.List aria-label="AI app" class="grid grid-cols-3 gap-1 rounded-lg bg-surface p-1">
					{#each ['ChatGPT', 'Claude', 'Other apps'] as app (app)}
						<Tabs.Trigger
							value={app}
							class="cursor-pointer rounded-md py-2 font-medium text-text/70 hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none aria-selected:bg-bg aria-selected:text-text aria-selected:shadow-sm"
						>
							{app}
						</Tabs.Trigger>
					{/each}
				</Tabs.List>

				<div
					class="mt-4 flex items-center rounded-lg border border-border bg-surface p-1 focus-within:ring-2 focus-within:ring-accent"
				>
					<textarea
						bind:this={address}
						aria-label="MCP server URL"
						value={serverUrl}
						readonly
						rows="1"
						onclick={(event) => event.currentTarget.select()}
						class="field-sizing-content min-w-0 flex-1 resize-none px-2 font-mono text-xs break-all outline-none"
					></textarea>
					<button
						type="button"
						aria-label="Copy server URL"
						onclick={copyServerUrl}
						class="flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-bg px-2.5 py-2 text-xs font-semibold hover:text-accent focus-visible:outline-accent"
					>
						{#if copyState === 'copied'}<Check size={14} />{:else}<Copy size={14} />{/if}
						<span aria-live="polite">{copyState === 'copied' ? 'Copied' : 'Copy'}</span>
					</button>
				</div>
				{#if copyState === 'manual'}
					<p role="status" class="mt-2 text-xs">Copy the selected server URL manually.</p>
				{/if}

				<Tabs.Content value="ChatGPT">
					<ol>
						<li>
							In ChatGPT, open <strong>Plugins</strong> and choose
							<strong>+ → Add custom MCP server</strong>.
						</li>
						<li>
							Enter <strong>{site.name}</strong> as the name, paste the server URL and choose
							<strong>OAuth</strong>.
						</li>
						<li>
							Choose <strong>Create as a plugin</strong>, then install it. Type <strong>@</strong> in
							a chat to select it.
						</li>
					</ol>
					<a
						href="https://chatgpt.com/plugins"
						target="_blank"
						rel="noopener noreferrer"
						onclick={copyServerUrl}
					>
						Copy URL and open ChatGPT <ArrowUpRight size={16} />
					</a>
				</Tabs.Content>
				<Tabs.Content value="Claude">
					<ol>
						<li>In Claude, review the connector for <strong>{site.name}</strong>.</li>
						<li>
							If the form doesn’t open, go to <strong>
								Customize → Connectors → Add custom connector
							</strong> and paste the URL.
						</li>
						<li>
							Choose <strong>OAuth</strong> and <strong>Automatic registration (DCR)</strong>, then
							connect.
						</li>
					</ol>
					<a href={claudeUrl} target="_blank" rel="noopener noreferrer">
						Open Claude <ArrowUpRight size={16} />
					</a>
				</Tabs.Content>
				<Tabs.Content value="Other apps">
					<ol>
						<li>Add a <strong>remote MCP server</strong> in your app’s settings.</li>
						<li>
							Name it <strong>{site.name}</strong> and paste the URL. Choose
							<strong>Streamable HTTP</strong> if asked for a transport.
						</li>
						<li>
							Connect with <strong>OAuth</strong>. The app must support dynamic client registration.
						</li>
					</ol>
				</Tabs.Content>
			</Tabs.Root>

			<p class="mt-4 border-t border-border pt-3 text-[0.8125rem] leading-relaxed text-text/75">
				Sign in with GitHub if prompted and choose <strong>Allow read access</strong>. The app can
				keep reading until you sign out of that session or it expires.
			</p>
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>

<style>
	ol {
		margin: 1rem 0;
		padding-left: 1.25rem;
		list-style: decimal;
		line-height: 1.55;
		overflow-wrap: anywhere;
	}
	li {
		padding-left: 0.25rem;
	}
	li + li {
		margin-top: 0.5rem;
	}
	li::marker {
		color: var(--color-accent);
		font-weight: 600;
	}
	a {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.5rem;
		border-radius: 0.5rem;
		background: var(--color-text);
		color: var(--color-bg);
		padding: 0.6875rem;
		font-weight: 600;
		text-decoration: none;
	}
	a:hover {
		opacity: 0.9;
	}
	a:focus-visible {
		outline: 2px solid var(--color-accent);
		outline-offset: 2px;
	}
</style>
