import { ok, strictEqual } from 'node:assert/strict';

import type {
	SerializedAttachment,
	SerializedDurableAttachment,
} from '#lib/server/confession/attachment.ts';
import { type LogMessage, visitLogMedia } from '#lib/server/confession/log-media.ts';
import { normalizeDiscordAttachmentUrl } from '#lib/url/discord.ts';

export interface LogUpload extends SerializedDurableAttachment {
	proxyUrl: string;
}

/** Match unique outgoing names. Discord's return order can differ from the modal selection. */
export function extractDurableAttachmentMetadata(
	message: LogMessage,
	requested: SerializedAttachment[],
) {
	if (requested.length === 0) return [];

	const { id: messageId, channel_id: channelId } = message;
	const byFilename = new Map<string, LogUpload>();
	const seen = new Set<string>();

	visitLogMedia(
		message,
		({ proxy_url, content_type, width, height }, { filename, attachmentId, url }) => {
			if (seen.has(attachmentId)) return;
			seen.add(attachmentId);

			const unsignedUrl = normalizeDiscordAttachmentUrl(url);
			byFilename.set(filename, {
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
		},
	);

	strictEqual(seen.size, requested.length, 'Incomplete moderator log uploads');
	return requested.map(({ id, filename, contentType }) => {
		const durableAttachment = byFilename.get(filename);
		ok(typeof durableAttachment !== 'undefined', 'Missing file on the moderator log');
		durableAttachment.contentType = contentType ?? durableAttachment.contentType;
		return { attachmentId: id, durableAttachment };
	});
}
