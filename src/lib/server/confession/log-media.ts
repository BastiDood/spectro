import type { Message, ReturnedMedia } from '#lib/server/models/discord/message/index.ts';
import { type DiscordAttachmentCdnUrl, parseDiscordAttachmentCdnUrl } from '#lib/url/discord.ts';

export type LogMessage = Pick<Message, 'id' | 'channel_id' | 'components'>;

/** Only expose attachments from the log channel, never arbitrary external media. */
export function visitLogMedia(
	{ components, channel_id }: LogMessage,
	accept: (media: ReturnedMedia, parsed: DiscordAttachmentCdnUrl) => void,
) {
	if (typeof components === 'undefined') return;
	for (const component of components) {
		if (typeof component.components === 'undefined') {
			visit(component);
		} else {
			for (const child of component.components) visit(child);
		}
	}

	function visit({ file, items }: NonNullable<Message['components']>[number]) {
		if (typeof file !== 'undefined') collect(file);
		if (typeof items !== 'undefined') {
			for (const entry of items) if ('media' in entry) collect(entry.media);
		}
	}

	function collect(media: ReturnedMedia) {
		const parsed = parseDiscordAttachmentCdnUrl(media.url);
		if (parsed?.namespace !== 'attachments' || parsed.channelId !== channel_id) return;
		if (
			typeof media.attachment_id === 'string' &&
			media.attachment_id !== parsed.attachmentId
		) {
			return;
		}
		accept(media, parsed);
	}
}
