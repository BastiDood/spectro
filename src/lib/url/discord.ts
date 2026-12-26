const DISCORD_ATTACHMENT_CDN_HOST = 'cdn.discordapp.com';

export type DiscordAttachmentCdnNamespace = 'attachments' | 'ephemeral-attachments';

export interface DiscordAttachmentCdnUrl {
	attachmentId: string;
	channelId: string;
	filename: string;
	namespace: DiscordAttachmentCdnNamespace;
	url: URL;
}

export function parseDiscordAttachmentCdnUrl(url: string): DiscordAttachmentCdnUrl | null {
	const parsedUrl = URL.parse(url);
	if (parsedUrl === null) return null;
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
				namespace: validatedNamespace,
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

/** Removes query parameters and fragments from a Discord attachment URL. */
export function normalizeDiscordAttachmentUrl(url: string | URL) {
	const normalizedUrl = typeof url === 'string' ? new URL(url) : url;
	normalizedUrl.search = '';
	normalizedUrl.hash = '';

	return normalizedUrl.toString();
}
