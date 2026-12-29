export interface SerializedAttachment {
	id: string;
	filename: string;
	title?: string | null;
	contentType: string | null;
}

export interface SerializedDurableAttachment extends SerializedAttachment {
	channelId: string;
	messageId: string;
	url: string;
	height: number | null;
	width: number | null;
}

export interface LogUpload extends SerializedDurableAttachment {
	proxyUrl: string;
}

export function isGalleryMedia({ contentType }: SerializedAttachment) {
	if (contentType === null) return false;

	const end = contentType.indexOf(';');
	const mime = end === -1 ? contentType : contentType.slice(0, end);
	switch (mime) {
		case 'image/png':
		case 'image/jpeg':
		case 'image/webp':
		case 'image/gif':
		case 'image/avif':
		case 'video/mp4':
		case 'video/webm':
		case 'video/quicktime':
			return true;
		default:
			return false;
	}
}
