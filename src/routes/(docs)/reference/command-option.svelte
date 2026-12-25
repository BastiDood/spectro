<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		required?: boolean;
		tooltip: string;
		children: Snippet;
	}

	const { required = false, tooltip, children }: Props = $props();
</script>

<span
	class={['badge tooltip tooltip-accent', required ? 'badge-secondary' : 'badge-neutral']}
	data-tip={tooltip}
>
	{@render children()}
</span>
