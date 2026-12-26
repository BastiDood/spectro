export interface SerializedAttachment {
	id: string;
	filename: string;
	contentType: string | null;
	url: string;
	proxyUrl: string;
	height?: number | null;
	width?: number | null;
}

export interface SerializedDurableAttachment extends SerializedAttachment {
	channelId: string;
	messageId: string;
}
