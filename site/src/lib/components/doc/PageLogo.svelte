<script lang="ts">
	import Icon from '$lucide-icon';
	import type { PageLabel } from '$lib/types';

	const {
		logo,
		size = 16,
		class: className = 'me-1.5'
	}: { logo?: PageLabel['logo']; size?: number; class?: string } = $props();
</script>

{#if logo}
	<Icon
		icon={logo}
		{size}
		aria-hidden="true"
		class={['inline-block shrink-0 align-middle', className]}
	/>
{/if}
