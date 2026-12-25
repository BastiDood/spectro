const DISCORD_ATTACHMENT_CDN_HOST = 'cdn.discordapp.com';

export type DiscordAttachmentCdnNamespace = 'attachments' | 'ephemeral-attachments';

export interface DiscordAttachmentCdnUrl {
	attachmentId: string;
	channelId: string;
	filename: string;
	namespace: DiscordAttachmentCdnNamespace;
	url: URL;
}

export function parseDiscordAttachmentCdnUrl(url: string) {
	let parsedUrl: URL;
	try {
		parsedUrl = new URL(url);
	} catch {
		return null;
	}

	if (parsedUrl.protocol !== 'https:' || parsedUrl.hostname !== DISCORD_ATTACHMENT_CDN_HOST) {
		return null;
	}

	const [root, namespace, channelId, attachmentId, filename, ...rest] =
		parsedUrl.pathname.split('/');

	if (root !== '') return null;
	if (
		typeof namespace === 'undefined' ||
		typeof channelId === 'undefined' ||
		channelId === '' ||
		typeof attachmentId === 'undefined' ||
		attachmentId === '' ||
		typeof filename === 'undefined' ||
		filename === '' ||
		rest.length > 0
	) {
		return null;
	}

	const validatedNamespace = validateAttachmentNamespace(namespace);
	return typeof validatedNamespace === 'undefined'
		? null
		: {
				attachmentId,
				channelId,
				filename,
				namespace,
				url: parsedUrl,
			};
}

function validateAttachmentNamespace(namespace: string) {
	switch (namespace) {
		case 'attachments':
		case 'ephemeral-attachments':
			return namespace;
		default:
			break;
	}
}

/** Removes search query parameters from a Discord attachment URL. */
export function normalizeDiscordAttachmentUrl(url: string) {
	const normalizedUrl = new URL(url);
	normalizedUrl.search = '';
	return normalizedUrl.toString();
}
