<script lang="ts">
	let { publicNoteUrl }: { publicNoteUrl?: string } = $props();

	const linkClass = 'text-accent underline underline-offset-2';
	const encodedPrompt = $derived(
		publicNoteUrl
			? encodeURIComponent(
					`Use this public note as context for my next question.\n\n${publicNoteUrl}`
				)
			: undefined
	);
	const chatgptUrl = $derived(
		encodedPrompt ? `https://chatgpt.com/?prompt=${encodedPrompt}` : 'https://chatgpt.com/'
	);
	const claudeUrl = $derived(
		encodedPrompt ? `https://claude.ai/new?q=${encodedPrompt}` : 'https://claude.ai/new'
	);
</script>

{publicNoteUrl ? 'Use the public note link in' : 'Paste into'}
<a class={linkClass} href={chatgptUrl} target="_blank" rel="noopener noreferrer">ChatGPT</a>
or
<a class={linkClass} href={claudeUrl} target="_blank" rel="noopener noreferrer">Claude</a>.
