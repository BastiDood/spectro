<script lang="ts">
	import { page } from '$app/state';
	import type { Snippet } from 'svelte';
	import type { HTMLAnchorAttributes } from 'svelte/elements';

	interface Props extends HTMLAnchorAttributes {
		children: Snippet;
	}

	const { children, class: className, ...props }: Props = $props();
</script>

<a {...props} class={[className, { 'menu-active': page.url.pathname === props.href }]}>
	{@render children()}
</a>
