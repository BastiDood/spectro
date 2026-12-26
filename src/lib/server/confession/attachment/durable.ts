import { ok, strictEqual } from 'node:assert/strict';

import type { Attachment } from '#lib/server/models/discord/attachment/index.ts';
import type { Message, ReturnedMedia } from '#lib/server/models/discord/message/index.ts';
import { parseDiscordAttachmentCdnUrl } from '#lib/url/discord.ts';

import type { SerializedAttachment, SerializedDurableAttachment } from './model.ts';

type DurableMessage = Pick<Message, 'id' | 'channel_id' | 'attachments' | 'components'>;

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

/** Discord can expose an upload in the attachment list, in a component, or both. */
export function readLogUploads({
	id: messageId,
	channel_id: channelId,
	attachments,
	components,
}: DurableMessage) {
	const uploads = new Map<string, SerializedDurableAttachment>();
	const children = components?.flatMap(component => component.components ?? [component]);
	const sources: (Attachment | ReturnedMedia)[] = [];
	if (typeof children !== 'undefined') {
		for (const { file, items } of children) {
			if (typeof file !== 'undefined') sources.push(file);
			if (typeof items !== 'undefined') {
				for (const entry of items) if ('media' in entry) sources.push(entry.media);
			}
		}
	}

	if (typeof attachments !== 'undefined') sources.push(...attachments);
	for (const item of sources) {
		const parsed = parseDiscordAttachmentCdnUrl(item.url);
		if (parsed?.namespace !== 'attachments' || parsed.channelId !== channelId) {
			continue;
		}

		const { filename, attachmentId } = parsed;

		if ('id' in item) strictEqual(item.id, attachmentId);
		if ('attachment_id' in item && typeof item.attachment_id === 'string') {
			strictEqual(item.attachment_id, attachmentId);
		}

		uploads.set(attachmentId, {
			id: attachmentId,
			messageId,
			channelId,
			filename: 'filename' in item ? item.filename : filename,
			contentType: item.content_type ?? null,
			url: item.url,
			proxyUrl: item.proxy_url ?? item.url,
			width: item.width ?? null,
			height: item.height ?? null,
		});
	}

	return uploads;
}
