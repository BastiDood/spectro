<script lang="ts">
	import CommandOption from './command-option.svelte';
</script>

{#snippet permissionBadge(perms: string)}
	<div class="badge place-self-center badge-outline badge-info">{perms}</div>
{/snippet}

<section>
	<h1 class="font-medium">Command Reference</h1>
	<p>
		Spectro hides your name on public posts and replies but logs every submission. Anyone who
		can read the moderator log can see who sent them. For setup instructions, see the
		<a class="link link-primary" href="/guide/#set-up">guide</a>.
	</p>
</section>
<section>
	<h2 id="basic-usage">Basic Usage</h2>
	<section>
		<div id="help" class="flex flex-col items-center gap-2 lg:flex-row lg:items-start">
			<div
				class="w-fit self-center rounded-md bg-base-300 px-4 py-2 font-mono text-lg font-bold text-primary drop-shadow-md"
			>
				<span>/help</span>
				<CommandOption tooltip="Share the response with the channel.">public</CommandOption>
			</div>
		</div>
		<p class="mb-10">
			List the commands and their required permissions. Only you see the response unless you
			set <code>public</code> to <code>true</code>. You can also use <code>/help</code> in a
			direct message.
		</p>
	</section>
	<section>
		<div id="info" class="flex flex-col items-center gap-2 lg:flex-row lg:items-start">
			<div
				class="w-fit self-center rounded-md bg-base-300 px-4 py-2 font-mono text-lg font-bold text-primary drop-shadow-md"
			>
				<span>/info</span>
				<CommandOption tooltip="Share the response with the channel.">public</CommandOption>
			</div>
		</div>
		<p class="mb-10">
			View project details, report a bug, or browse the source code. The response is private
			by default. Set <code>public</code> to <code>true</code> to share it with the channel.
			You can also use <code>/info</code> in a direct message.
		</p>
	</section>
	<section>
		<div
			id="confess"
			class="flex scroll-mt-10 flex-col items-center gap-2 lg:flex-row lg:items-start"
		>
			<div
				class="w-fit self-center rounded-md bg-base-300 px-4 py-2 font-mono text-lg font-bold text-primary drop-shadow-md"
			>
				<span>/confess</span>
			</div>
			{@render permissionBadge('Send Messages')}
		</div>
		<p class="mb-10">
			Open the form to post anonymously in the current confession channel or thread. Threads
			use the parent channel's settings and moderator log.
		</p>
		<p class="mb-10">
			Confessions, replies, and first posts in new threads support Markdown and up to 3,500
			characters. With <span class="badge badge-accent">Attach Files</span>, you can include
			up to 10 files totaling less than 20 MB.
		</p>
		<p class="mb-10">
			In a thread, you need <span class="badge badge-accent">Send Messages in Threads</span>.
			Locked threads also require <span class="badge badge-accent">Manage Threads</span>.
		</p>
		<p class="mb-10">
			Spectro saves uploads in the moderator log before publishing the post. It groups
			supported images and videos in a gallery and lists other files below it. Expand the
			confession number to see the publication time and who can identify the author.
		</p>
	</section>
	<section>
		<div
			id="thread"
			class="flex scroll-mt-10 flex-col items-center gap-2 lg:flex-row lg:items-start"
		>
			<div
				class="w-fit self-center rounded-md bg-base-300 px-4 py-2 font-mono text-lg font-bold text-primary drop-shadow-md"
			>
				<span>/thread</span>
			</div>
			{@render permissionBadge('Create Public Threads')}
			{@render permissionBadge('Send Messages in Threads')}
		</div>
		<p class="mb-10">
			Start a public thread in a confession channel. Enter a title of up to 100 characters and
			the first message. If the channel requires approval, Spectro creates the thread once a
			moderator approves the post. To post in an existing thread, use <code>/confess</code>.
		</p>
	</section>
	<section>
		<div
			id="reply"
			class="flex scroll-mt-10 flex-col items-center gap-2 lg:flex-row lg:items-start"
		>
			<div
				class="w-fit self-center rounded-md bg-base-300 px-4 py-2 font-mono text-lg font-bold text-primary drop-shadow-md"
			>
				<span>Apps → Reply Anonymously</span>
			</div>
			{@render permissionBadge('Send Messages')}
		</div>
		<p class="mb-10">
			Reply to a message in the same channel or thread. Right-click the message or press and
			hold it, then choose <strong>Apps → Reply Anonymously</strong>. With
			<span class="badge badge-accent">Attach Files</span>, you can include files under the
			same limits as <a href="#confess" class="link link-primary">/confess</a>.
		</p>
		<p class="mb-10">
			In a thread, you need <span class="badge badge-accent">Send Messages in Threads</span>.
			Locked threads also require <span class="badge badge-accent">Manage Threads</span>.
		</p>
	</section>
	<section>
		<div
			id="thread-reply"
			class="flex scroll-mt-10 flex-col items-center gap-2 lg:flex-row lg:items-start"
		>
			<div
				class="w-fit self-center rounded-md bg-base-300 px-4 py-2 font-mono text-lg font-bold text-primary drop-shadow-md"
			>
				<span>Apps → Reply as Anonymous Thread</span>
			</div>
			{@render permissionBadge('Send Messages')}
			{@render permissionBadge('Create Public Threads')}
			{@render permissionBadge('Send Messages in Threads')}
		</div>
		<p class="mb-10">
			Start a public thread with your anonymous reply as the first post. Open the message menu
			in the main confession channel and select
			<strong>Apps → Reply as Anonymous Thread</strong>.
		</p>
		<p class="mb-10">
			If the channel requires approval, Spectro waits for a moderator to approve the reply
			before creating the thread. Inside an existing thread, choose
			<strong>Reply Anonymously</strong>.
		</p>
	</section>
</section>
<section>
	<h2 id="moderation">Moderation</h2>
	<section>
		<h3 id="channel-setup" class="scroll-mt-10">Channel Setup</h3>
		<div id="setup" class="flex flex-col items-center gap-2 lg:flex-row lg:items-start">
			<div
				class="w-fit self-center rounded-md bg-base-300 px-4 py-2 font-mono text-lg font-bold text-primary drop-shadow-md"
			>
				<span>/setup</span>
				<CommandOption tooltip="Choose the channel to configure.">
					confession-channel
				</CommandOption>
			</div>
			{@render permissionBadge('Manage Channels')}
		</div>
		<p>
			Enable confessions or change the settings for a channel. Set
			<code>confession-channel</code> to choose a channel. Otherwise, Spectro configures the
			current channel or the parent of the current thread.
		</p>
		<p>
			Select a private text channel under <strong>Log Channel</strong>. Keep the original log
			messages and grant Spectro
			<span class="badge badge-accent">Read Message History</span> there so it can retrieve
			files for approvals and resends.
		</p>
		<p class="mb-10">
			Choose <strong>Require Approval</strong> or <strong>Publish Immediately</strong>. You
			can also set a label of up to 60 characters and an accent color. Blank optional fields
			keep their current values. New channels publish immediately, use the label
			<code>Confession</code>, and have no accent color.
		</p>
	</section>
	<section>
		<h3 id="manage-confessions" class="scroll-mt-10">Manage Confessions</h3>
		<div id="lockdown" class="flex flex-col items-center gap-2 lg:flex-row lg:items-start">
			<div
				class="w-fit self-center rounded-md bg-base-300 px-4 py-2 font-mono text-lg font-bold text-primary drop-shadow-md"
			>
				<span>/lockdown</span>
			</div>
			{@render permissionBadge('Manage Channels')}
		</div>
		<p class="mb-10">
			Pause submissions without losing the current channel's settings. To resume, run
			<code>/setup</code> and select the log channel. Leave the optional fields blank to keep
			your settings.
		</p>
		<div id="resend" class="flex flex-col items-center gap-2 lg:flex-row lg:items-start">
			<div
				class="w-fit self-center rounded-md bg-base-300 px-4 py-2 font-mono text-lg font-bold text-primary drop-shadow-md"
			>
				<span>/resend</span>
				<CommandOption required tooltip="Enter the confession number.">
					confession
				</CommandOption>
			</div>
			{@render permissionBadge('Manage Messages')}
		</div>
		<p class="mb-10">
			Repost an approved confession in its original channel or thread. Run the command in the
			confession channel and enter the number without the <code>#</code>. Spectro uses the
			current channel settings.
		</p>
		<p class="mb-10">
			For posts with files, you also need
			<span class="badge badge-accent">Attach Files</span>. Spectro retrieves the files from
			the original moderator log and uploads fresh copies with the post. If a file is no
			longer available, Spectro can't resend the post.
		</p>
	</section>
</section>
