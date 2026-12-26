<script lang="ts">
	import BaselineAnnouncement from '@iconify-icons/ic/baseline-announcement';
	import Icon from '@iconify/svelte';
</script>

{#snippet command(hash: string)}
	<a href="/reference/#{hash}" class="link link-primary">/{hash}</a>
{/snippet}

<section>
	<h1 id="getting-started" class="font-medium">Getting Started</h1>
	<div class="alert alert-warning">
		<Icon icon={BaselineAnnouncement} width={24} />
		<span>Spectro is currently in closed beta.</span>
	</div>
	<p>
		If Spectro isn't on your server yet, ask a server admin to invite it. Before anyone can
		post, a moderator must
		<a href="#set-up" class="link link-primary">set up a confession channel</a>.
	</p>
</section>
<section>
	<h2 id="submit-confessions">Post a Confession</h2>
	<div class="alert alert-warning">
		<Icon icon={BaselineAnnouncement} width={24} />
		<span>
			Spectro logs every confession and reply. Anyone who can read the moderator log can see
			who submitted it. Check your files for names, faces, and other identifying details.
		</span>
	</div>
	<p>
		Run {@render command('confess')} in a confession channel or an existing thread to post
		without showing your name. In the form, write up to 3,500 characters and use Markdown for
		formatting. If the channel requires approval, a moderator reviews your post before Spectro
		publishes it.
	</p>
	<p>
		You can attach up to 10 files totaling less than 20 MB. You need
		<span class="badge badge-accent">Attach Files</span> to upload them. Spectro groups
		supported images and videos in a gallery and lists other files below it.
	</p>
	<p>
		Expand the confession number to see when Spectro published the post and who can see the
		author.
	</p>
	<ul>
		<li>
			To post in a channel, you need <span class="badge badge-accent">Send Messages</span>.
		</li>
		<li>
			To post in a thread, you need
			<span class="badge badge-accent">Send Messages in Threads</span>. Locked threads also
			require <span class="badge badge-accent">Manage Threads</span>.
		</li>
		<li>
			To start a public thread, run {@render command('thread')} in the confession channel.
			Enter a title and your first message. You need
			<span class="badge badge-accent">Create Public Threads</span> and
			<span class="badge badge-accent">Send Messages in Threads</span>.
		</li>
	</ul>
</section>
<section>
	<h2 id="reply-to-confessions">Reply Anonymously</h2>
	<p>
		Right-click a message on desktop or press and hold it on mobile. Open
		<strong>Apps</strong> and choose how to reply.
	</p>
	<ul>
		<li>
			<a href="/reference/#reply" class="link link-primary">Reply Anonymously</a> posts your
			reply in the same channel or thread. The same posting permissions apply.
		</li>
		<li>
			<a href="/reference/#thread-reply" class="link link-primary">
				Reply as Anonymous Thread
			</a>
			starts a public thread from a message in the main channel. You need
			<span class="badge badge-accent">Send Messages</span> as well as the permissions to
			start a thread.
		</li>
	</ul>
	<p>
		With <span class="badge badge-accent">Attach Files</span>, you can attach files to either
		type of reply. The same
		<a href="#submit-confessions" class="link link-primary">upload limits</a> apply.
	</p>
	<p>
		Inside an existing thread, choose <strong>Reply Anonymously</strong>. If the channel
		requires approval, Spectro waits for a moderator to approve your reply before posting it or
		creating a new thread.
	</p>
</section>
<section>
	<h2 id="set-up">Set Up a Confession Channel</h2>
	<p>
		You need
		<span class="badge badge-accent">Manage Channels</span> to set up a confession channel.
	</p>
	<ol>
		<li>
			Create a private text channel for moderator logs. Restrict access to staff who should be
			able to see authors' identities.
		</li>
		<li>
			Give Spectro <span class="badge badge-accent">View Channel</span> and
			<span class="badge badge-accent">Send Messages</span> in both channels. To support
			uploads, grant <span class="badge badge-accent">Attach Files</span> in both channels and
			<span class="badge badge-accent">Read Message History</span> in the log channel.
		</li>
		<li>
			For replies, give Spectro
			<span class="badge badge-accent">Read Message History</span> in the confession channel.
			To start public threads and post in them, Spectro needs
			<span class="badge badge-accent">Create Public Threads</span> and
			<span class="badge badge-accent">Send Messages in Threads</span>.
		</li>
		<li>
			Run {@render command('setup')} in the confession channel. In a thread, this command
			configures the parent channel. To choose another channel, set
			<code>confession-channel</code>.
		</li>
		<li>
			Under <strong>Log Channel</strong>, select the private staff channel. Choose
			<strong>Require Approval</strong> to review submissions or
			<strong>Publish Immediately</strong> to publish them as they arrive.
		</li>
		<li>
			Optionally, enter a label of up to 60 characters and pick an accent color. Submit the
			form to save your settings.
		</li>
	</ol>
	<p>
		Spectro saves uploaded files in the log channel before publishing them. Keep the original
		log messages so Spectro can retrieve the files for approvals and resends.
	</p>
	<p>
		New channels publish immediately, use the label <code>Confession</code>, and have no accent
		color. To change a setting, run {@render command('setup')} again and select the log channel.
		Leave any optional field blank to keep its current value.
	</p>
</section>
<section>
	<h2 id="approve-confessions">Review Submissions</h2>
	<p>
		Open the private log channel and find the pending confession. You need
		<span class="badge badge-accent">Manage Messages</span> to review it.
	</p>
	<p>
		Choose <span class="btn btn-success btn-xs">Publish</span> to post the confession or
		<span class="btn btn-error btn-xs">Delete</span> to reject it. Spectro records who made the
		decision and when. If a file from an older post is no longer available, Spectro can't
		publish it.
	</p>
	<div class="alert alert-warning">
		<Icon icon={BaselineAnnouncement} width={24} />
		<span>
			If you delete the log message in Discord, Spectro can't restore it. You lose the review
			buttons for pending posts and may lose access to the uploaded files.
		</span>
	</div>
</section>
<section>
	<h2 id="resend-confessions">Resend a Confession</h2>
	<p>
		You can only resend approved posts. If someone deletes a public post, find its number in the
		moderator log. Run
		{@render command('resend')} in the original confession channel and enter the number. For
		example, enter <code>58</code> for <strong>Confession #58</strong>.
	</p>
	<p>
		You need <span class="badge badge-accent">Manage Messages</span> and, for posts with files,
		<span class="badge badge-accent">Attach Files</span>. If Spectro can't retrieve a file,
		check that the original log message still exists and that Spectro can read the channel
		history. If an older upload is no longer available, Spectro can't resend the post.
	</p>
</section>
<section>
	<h2 id="panic-button">Pause Submissions</h2>
	<p>
		Run {@render command('lockdown')} in the confession channel to pause submissions without
		losing your settings. You need <span class="badge badge-accent">Manage Channels</span>.
	</p>
	<p>
		To resume, run {@render command('setup')} and select the private log channel. Leave the
		optional fields blank to keep your settings.
	</p>
</section>
