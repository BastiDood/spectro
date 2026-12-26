import { ok, strictEqual } from 'node:assert/strict';

import type {
	SerializedAttachment,
	SerializedDurableAttachment,
} from '#lib/server/confession/attachment.ts';
import type { Message, ReturnedMedia } from '#lib/server/models/discord/message/index.ts';
import { normalizeDiscordAttachmentUrl, parseDiscordAttachmentCdnUrl } from '#lib/url/discord.ts';

export interface LogUpload extends SerializedDurableAttachment {
	proxyUrl: string;
}

type DurableMessage = Pick<Message, 'id' | 'channel_id' | 'components'>;

/** Match unique outgoing names. Discord's return order can differ from the modal selection. */
export function extractDurableAttachmentMetadata(
	message: DurableMessage,
	requested: SerializedAttachment[],
) {
	const uploads = readLogUploads(message);
	strictEqual(uploads.size, requested.length, 'Incomplete moderator log uploads');

	const byFilename = new Map<string, LogUpload>();
	for (const upload of uploads.values()) byFilename.set(upload.filename, upload);

	return requested.map(({ id, filename, contentType }) => {
		const saved = byFilename.get(filename);
		ok(typeof saved !== 'undefined', 'Missing file on the moderator log');

		return {
			attachmentId: id,
			durableAttachment: {
				...saved,
				contentType: contentType ?? saved.contentType,
			},
		};
	});
}

/** Read only files and gallery items displayed in the Components V2 moderator log. */
function readLogUploads({ id: messageId, channel_id: channelId, components }: DurableMessage) {
	const uploads = new Map<string, LogUpload>();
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

	for (const { url, proxy_url, attachment_id, content_type, width, height } of sources) {
		const parsed = parseDiscordAttachmentCdnUrl(url);
		if (parsed?.namespace !== 'attachments' || parsed.channelId !== channelId) {
			continue;
		}

		const { filename, attachmentId } = parsed;

		if (typeof attachment_id === 'string') {
			strictEqual(attachment_id, attachmentId);
		}

		const unsignedUrl = normalizeDiscordAttachmentUrl(parsed.url);

		uploads.set(attachmentId, {
			id: attachmentId,
			url: unsignedUrl,
			proxyUrl:
				typeof proxy_url === 'string'
					? normalizeDiscordAttachmentUrl(proxy_url)
					: unsignedUrl,
			messageId,
			channelId,
			filename,
			contentType: content_type ?? null,
			width: width ?? null,
			height: height ?? null,
		});
	}

	return uploads;
}
