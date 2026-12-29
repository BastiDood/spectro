# Confession Attachments

## Submission

Each confession, reply or thread form contains one optional `File Upload`. Discord returns an ordered list of IDs in `values` and a lookup table in `resolved.attachments`. Resolve only the selected IDs, in that order. Reject missing or repeated IDs, more than ten files, or batches totaling 20 MB or more. Check `ATTACH_FILES` when the list is nonempty.

The `discord/confession.submit` event carries the signed modal URLs for the initial download. Inngest can retain this event. Spectro excludes those URLs from step results and PostgreSQL. Each `ephemeral_attachment` row records the source ID and a zero-based position unique within the confession.

## Durable Copies

1. Download the original files from Discord with their signed query strings intact. Keep bytes inside the delivery step.
2. Upload them together to the moderator log. Keep a single upload's `filename` unchanged. For multiple files, append a hyphen and the zero-based `position` before the final extension, as in `SPOILER_photo-0.png` or `README-1`. Store the supplied `title` or, if absent, the original `filename`. Both can identify the author.
3. Match only files and gallery items in the Components V2 log to the generated names. Deduplicate repeated references by Discord attachment ID. Refuse an incomplete batch.
4. Save the entire batch of durable copies with one atomic upsert before public posting or confirming a pending submission. Each `durable_attachment` row references one source upload and requires the log channel, message and attachment IDs. A unique foreign key allows at most one durable copy per source. Retries update that copy. Store both source and moderator-log URLs and their proxies without query parameters or fragments. Source uploads require a proxy URL. If a moderator log media item omits its proxy URL, store its unsigned CDN URL instead.

The moderator log is the storage anchor. Deleting it may make files unavailable. A missing durable record blocks approval and resend. Moderators can still reject a confession with missing files.

## Delivery

Each new message uploads its own files. Use the upload `filename` for component references and reuse the stored `title` on approval and resend. Omit a matching final extension from the outgoing title because Discord appends it. Older submissions without a title keep their generated names. Use one Media Gallery for supported images and videos, then a File component for each remaining attachment. Retain attachment IDs when editing the original moderator log.

`withDownloads` opens the CDN requests in parallel and lends their bodies to the first upload. Its `finally` block aborts outstanding requests if acquisition fails or the upload callback exits. The Discord client adapts each upload to `File.stream()` for Node's multipart encoder. Check the declared sizes before uploading and validate each stream as the bytes pass through.

Pending submissions stream directly to the log. Manual approvals stream directly to the target. Immediate publication and resends own a `ReplayBuffer` for the current delivery attempt. It retains one copy while the log upload consumes the sources. After the source scope closes, `take()` transfers the completed batch to the target upload exactly once. An incomplete batch cannot be replayed.

Approvals and resends read the original moderator log once for fresh signed URLs. The bot needs View Channel and Read Message History in that channel. Match files by attachment ID.

Keep transfers inside one Inngest step. Never return file bytes or signed URLs from the step. A retry can repeat transfers, so use separate stable nonces for the log and the post.

See the Discord [component reference](https://docs.discord.com/developers/components/reference), [message endpoints](https://docs.discord.com/developers/resources/message) and [signed attachment URL rules](https://docs.discord.com/developers/reference#signed-attachment-cdn-urls).
