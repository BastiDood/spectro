import { ok, strictEqual } from 'node:assert/strict';

import type {
	SerializedAttachment,
	SerializedDurableAttachment,
} from '#lib/server/confession/attachment.ts';
import type { Message, ReturnedMedia } from '#lib/server/models/discord/message/index.ts';
import { parseDiscordAttachmentCdnUrl } from '#lib/url/discord.ts';

type DurableMessage = Pick<Message, 'id' | 'channel_id' | 'components'>;

/** Match unique outgoing names. Discord's return order can differ from the modal selection. */
export function extractDurableAttachmentMetadata(
	message: DurableMessage,
	requested: SerializedAttachment[],
) {
	const uploads = readLogUploads(message);
	strictEqual(uploads.size, requested.length, 'Incomplete moderator log uploads');

	const byFilename = new Map<string, SerializedDurableAttachment>();
	for (const upload of uploads.values()) byFilename.set(upload.filename, upload);

	return requested.map(({ id, filename, contentType }) => {
		const saved = byFilename.get(filename);
		ok(typeof saved !== 'undefined', 'Missing file on the moderator log');

		return {
			attachmentId: id,
			durableAttachment: {
				...saved,
				contentType: contentType ?? saved.contentType,
				height: saved.height ?? null,
				width: saved.width ?? null,
			},
		};
	});
}

/** Read only files and gallery items displayed in the Components V2 moderator log. */
function readLogUploads({ id: messageId, channel_id: channelId, components }: DurableMessage) {
	const uploads = new Map<string, SerializedDurableAttachment>();
	const children = components?.flatMap(component => component.components ?? [component]);
	const sources: ReturnedMedia[] = [];
	if (typeof children !== 'undefined') {
		for (const { file, items } of children) {
			if (typeof file !== 'undefined') sources.push(file);
			if (typeof items !== 'undefined') {
				for (const entry of items) if ('media' in entry) sources.push(entry.media);
			}
		}
	}

	for (const { url, attachment_id, content_type, width, height } of sources) {
		const parsed = parseDiscordAttachmentCdnUrl(url);
		if (parsed?.namespace !== 'attachments' || parsed.channelId !== channelId) {
			continue;
		}

		const { filename, attachmentId } = parsed;

		if (typeof attachment_id === 'string') {
			strictEqual(attachment_id, attachmentId);
		}

		uploads.set(attachmentId, {
			id: attachmentId,
			messageId,
			channelId,
			filename,
			contentType: content_type ?? null,
			url: parsed.url.origin + parsed.url.pathname,
			width: width ?? null,
			height: height ?? null,
		});
	}

	return uploads;
}
