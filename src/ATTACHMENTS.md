# Confession Attachments

## Submission

Each confession, reply or thread form contains one optional `File Upload`. Discord returns an ordered list of IDs in `values` and a lookup table in `resolved.attachments`. Resolve only the selected IDs, in that order. Reject missing or repeated IDs, more than ten files, or batches totaling 20 MB or more. Check `ATTACH_FILES` when the list is nonempty.

The `discord/confession.submit` event carries the signed modal URLs for the initial download. Inngest can retain this event. Spectro excludes those URLs from step results and PostgreSQL. Each `ephemeral_attachment` row records the source ID and a zero-based position unique within the confession.

## Durable Copies

1. Download the original files from Discord with their signed query strings intact. Keep bytes inside the delivery step.
2. Upload them together to the moderator log. Give each upload a distinct name based on confession number and position. Preserve its extension and spoiler prefix. Files can still contain identifying information.
3. Match only files and gallery items in the Components V2 log to the generated names. Deduplicate repeated references by Discord attachment ID. Refuse an incomplete batch.
4. Save the entire batch of durable copies with one atomic upsert before public posting or confirming a pending submission. Each `durable_attachment` row references one source upload and requires the log channel, message and attachment IDs. A unique foreign key allows at most one durable copy per source. Retries update that copy. Store both source and moderator-log URLs and their proxies without query parameters or fragments. Source uploads require a proxy URL. If a moderator log media item omits its proxy URL, store its unsigned CDN URL instead.

The moderator log is the storage anchor. Deleting it may make files unavailable. A missing durable record blocks approval and resend. Moderators can still reject a confession with missing files.

## Delivery

Each new message uploads its own files. Use one Media Gallery for supported images and videos, then a File component for each remaining attachment. Retain attachment IDs when editing the original moderator log.

Immediate publication reuses the same in-memory files after logging and persisting the upload metadata. Pending submissions stop there. Approvals and resends read the original moderator log once for fresh signed URLs. The bot needs View Channel and Read Message History in that channel. Match files by attachment ID and download them in parallel. A resend uploads to the log before publishing, reusing the same files.

Keep transfers inside one Inngest step. Never return file bytes or signed URLs from the step. A retry can repeat transfers, so use separate stable nonces for the log and the post.

See the Discord [component reference](https://docs.discord.com/developers/components/reference), [message endpoints](https://docs.discord.com/developers/resources/message) and [signed attachment URL rules](https://docs.discord.com/developers/reference#signed-attachment-cdn-urls).
