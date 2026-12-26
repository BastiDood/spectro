<script lang="ts">
	import DocsLayout from '#lib/layouts/docs-layout.svelte';

	const { children } = $props();
</script>

<!-- <slot /> -->
<DocsLayout content={children}>
	{#snippet navigation(onclick)}
		<li><a {onclick} href="#submit-confessions">Post a Confession</a></li>
		<li><a {onclick} href="#reply-to-confessions">Reply Anonymously</a></li>
		<li><a {onclick} href="#set-up">Set Up a Confession Channel</a></li>
		<li><a {onclick} href="#approve-confessions">Review Submissions</a></li>
		<li><a {onclick} href="#resend-confessions">Resend a Confession</a></li>
		<li><a {onclick} href="#panic-button">Pause Submissions</a></li>
	{/snippet}
</DocsLayout>
