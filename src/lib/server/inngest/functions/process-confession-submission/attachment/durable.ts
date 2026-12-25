import { ok, strictEqual } from 'node:assert/strict';

import { assertOptional } from '#lib/server/assert.ts';
import type { Message } from '#lib/server/models/discord/message/index.ts';
import { parseDiscordAttachmentCdnUrl } from '#lib/url/discord.ts';

export interface DurableAttachmentMetadata {
	id: string;
	messageId: string;
	channelId: string;
	filename: string;
	contentType: string | null;
	url: string;
	proxyUrl: string;
	height: number | null;
	width: number | null;
}

export type DurableAttachmentMessage = Pick<
	Message,
	'attachments' | 'channel_id' | 'embeds' | 'id'
>;

export function extractDurableAttachmentMetadata({
	attachments,
	embeds,
	channel_id,
	id,
}: DurableAttachmentMessage) {
	const attachment = assertOptional(attachments ?? []);
	let durableAttachment: DurableAttachmentMetadata | null = null;
	if (typeof attachment === 'undefined') {
		const embed = assertOptional(embeds ?? []);
		if (typeof embed !== 'undefined') {
			ok(typeof embed.image !== 'undefined');
			ok(typeof embed.image.proxy_url !== 'undefined');

			const parsedAttachmentUrl = parseDiscordAttachmentCdnUrl(embed.image.url);
			ok(parsedAttachmentUrl !== null);
			strictEqual(parsedAttachmentUrl.namespace, 'attachments');
			strictEqual(parsedAttachmentUrl.channelId, channel_id);

			durableAttachment = {
				id: parsedAttachmentUrl.attachmentId,
				messageId: id,
				channelId: channel_id,
				filename: parsedAttachmentUrl.filename,
				url: embed.image.url,
				proxyUrl: embed.image.proxy_url,
				contentType: embed.image.content_type ?? null,
				height: embed.image.height ?? null,
				width: embed.image.width ?? null,
			};
		}
	} else {
		durableAttachment = {
			id: attachment.id,
			messageId: id,
			channelId: channel_id,
			filename: attachment.filename,
			contentType: attachment.content_type ?? null,
			url: attachment.url,
			proxyUrl: attachment.proxy_url,
			height: attachment.height ?? null,
			width: attachment.width ?? null,
		};
	}

	return durableAttachment;
}
