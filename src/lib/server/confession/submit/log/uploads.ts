import { ok, strictEqual } from 'node:assert/strict';

import type { LogUpload } from '#lib/server/confession/attachment.ts';
import { type LogMessage, visitLogMedia } from '#lib/server/confession/log-media.ts';
import type { RequestedAttachmentData } from '#lib/server/confession/submit/event.ts';
import { normalizeDiscordAttachmentUrl } from '#lib/url/discord.ts';

/** Match unique outgoing names. Discord's return order can differ from the modal selection. */
export function extractDurableAttachmentMetadata(
	message: LogMessage,
	requested: Pick<RequestedAttachmentData, 'id' | 'filename' | 'title' | 'contentType'>[],
) {
	if (requested.length === 0) return [];

	const { id: messageId, channel_id: channelId } = message;
	const byFilename = new Map<string, LogUpload>();
	const seen = new Set<string>();

	visitLogMedia(
		message,
		({ proxy_url, content_type, width, height }, { filename: encoded, attachmentId, url }) => {
			if (seen.has(attachmentId)) return;
			seen.add(attachmentId);

			const filename = decodeURIComponent(encoded);
			const unsignedUrl = normalizeDiscordAttachmentUrl(url);
			byFilename.set(filename, {
				id: attachmentId,
				url: unsignedUrl,
				proxyUrl:
					typeof proxy_url === 'undefined'
						? unsignedUrl
						: normalizeDiscordAttachmentUrl(proxy_url),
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
	return requested.map(({ id, filename, title, contentType }) => {
		const durableAttachment = byFilename.get(filename);
		ok(typeof durableAttachment !== 'undefined', 'Missing file on the moderator log');
		durableAttachment.title = title;
		durableAttachment.contentType = contentType ?? durableAttachment.contentType;
		return { attachmentId: id, durableAttachment };
	});
}
