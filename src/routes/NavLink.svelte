<script lang="ts">
  import type { HTMLAnchorAttributes } from 'svelte/elements';
  import type { Snippet } from 'svelte';

  import { page } from '$app/state';

  interface Props extends HTMLAnchorAttributes {
    children: Snippet;
  }

  const { children, class: className, ...props }: Props = $props();
</script>

<a {...props} class={[className, { 'menu-active': page.url.pathname === props.href }]}>
  {@render children()}
</a>
