import {
	ATTR_HTTP_RESPONSE_HEADER,
	ATTR_HTTP_RESPONSE_STATUS_CODE,
} from '@opentelemetry/semantic-conventions';
import { NonRetriableError } from 'inngest';

import type { DiscordClient } from '#lib/server/api/discord/index.ts';
import type { SerializedDurableAttachment } from '#lib/server/confession/attachment.ts';
import { type LogMessage, visitLogMedia } from '#lib/server/confession/log-media.ts';
import { UPLOAD_LIMIT_BYTES } from '#lib/server/models/discord/attachment/index.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

const SERVICE_NAME = 'inngest.process-confession-submission.download';
const logger = Logger.byName(SERVICE_NAME);
const tracer = Tracer.byName(SERVICE_NAME);
const httpResponseHeader = ATTR_HTTP_RESPONSE_HEADER;

export class BadDownloadResponseError extends Error {
	override name = 'BadDownloadResponseError';

	constructor() {
		super('Failed to download the attachment.');
	}

	static throwNew(): never {
		const error = new BadDownloadResponseError();
		logger.error(
			error.message,
			'spectro.inngest.confession_submission.attachment_download_failed.exception',
			{ error },
		);
		throw error;
	}
}

export class MissingBodyError extends NonRetriableError {
	override name = 'MissingBodyError';

	constructor() {
		super('The response body is missing.');
	}

	static throwNew(): never {
		const error = new MissingBodyError();
		logger.error(
			error.message,
			'spectro.inngest.confession_submission.attachment_body_missing.exception',
			{ error },
		);
		throw error;
	}
}

export class MissingContentLengthHeaderError extends NonRetriableError {
	override name = 'MissingContentLengthHeaderError';
	readonly contentLength: string | undefined;

	constructor(contentLength?: string) {
		super(
			typeof contentLength === 'undefined'
				? 'The `Content-Length` header is missing.'
				: `The Content-Length header is malformed: ${contentLength}`,
		);
		this.contentLength = contentLength;
	}

	static throwNew(contentLength?: string): never {
		const boundedContentLength = contentLength?.slice(0, 128);
		const error = new MissingContentLengthHeaderError(boundedContentLength);
		if (typeof boundedContentLength === 'undefined') {
			logger.error(
				error.message,
				'spectro.inngest.confession_submission.attachment_content_length_missing.exception',
				{ error },
			);
		} else {
			logger.error(
				error.message,
				'spectro.inngest.confession_submission.attachment_content_length_malformed.exception',
				{
					attributes: { 'spectro.attachment.content_length': boundedContentLength },
					error,
				},
			);
		}

		throw error;
	}
}

export class AttachmentTooLargeError extends NonRetriableError {
	override name = 'AttachmentTooLargeError';
	readonly contentLength: number;
	readonly limitBytes: number;

	constructor(contentLength: number, limitBytes: number) {
		super(`Attachment too large: ${contentLength} >= ${limitBytes} bytes.`);
		this.contentLength = contentLength;
		this.limitBytes = limitBytes;
	}

	static throwNew(contentLength: number, limitBytes: number): never {
		const error = new AttachmentTooLargeError(contentLength, limitBytes);
		logger.error(
			error.message,
			'spectro.inngest.confession_submission.attachment_too_large.exception',
			{
				attributes: {
					'spectro.attachment.maximum_size_bytes': limitBytes,
					'spectro.attachment.content_length_bytes': contentLength,
				},
				error,
			},
		);
		throw error;
	}
}

const NUMBER_REGEXP = /^(?:0|[1-9]\d*)$/u;

interface Download {
	filename: string;
	title?: string | null;
	contentType: string | null;
	url: string;
}

export async function getLogDownloads(
	discord: Pick<DiscordClient, 'getMessage'>,
	attachments: SerializedDurableAttachment[],
) {
	const { value: first } = attachments.values().next();
	if (typeof first === 'undefined') return [];

	const message = await discord.getMessage(first.channelId, first.messageId);
	return message === null
		? 'Spectro cannot read the original moderator log. Check the message and the Read Message History permission for Spectro'
		: (resolveLogDownloads(message, attachments) ??
				'an attachment is missing from the original moderator log');
}

/** Resolve fresh signed URLs in submission order before starting any transfers. */
export function resolveLogDownloads(
	message: LogMessage,
	attachments: SerializedDurableAttachment[],
) {
	const urls = new Map<string, string>();
	visitLogMedia(message, ({ url }, { attachmentId }) => {
		urls.set(attachmentId, url);
	});

	const downloads: Download[] = [];
	for (const { id, messageId, channelId, filename, title, contentType } of attachments) {
		if (messageId !== message.id || channelId !== message.channel_id) return null;

		const url = urls.get(id);
		if (typeof url === 'undefined') return null;
		downloads.push({ url, filename, title: title ?? null, contentType });
	}

	return downloads;
}

/** Source streams are borrowed only until the upload callback settles. */
export async function withDownloads<T>(
	request: typeof fetch,
	attachments: readonly Download[],
	upload: (sources: readonly DownloadSource[]) => Promise<T>,
) {
	if (attachments.length === 0) return await upload([]);

	const controller = new AbortController();
	try {
		const sources = await Promise.all(
			attachments.map(async attachment => {
				const response = await request(attachment.url, {
					redirect: 'error',
					signal: controller.signal,
					headers: { 'Accept-Encoding': 'identity' },
				});
				return prepareDownload(response, UPLOAD_LIMIT_BYTES, attachment);
			}),
		);

		return await upload(sources);
	} finally {
		controller.abort();
	}
}

export type DownloadSource = ReturnType<typeof prepareDownload>;

export function prepareDownload(
	response: Response,
	limitBytes: number,
	{ filename, title, contentType }: Pick<Download, 'filename' | 'title' | 'contentType'>,
) {
	return tracer.span('prepare-attachment', span => {
		span.setAttributes({
			[ATTR_HTTP_RESPONSE_STATUS_CODE]: response.status,
			'spectro.attachment.maximum_size_bytes': limitBytes,
		});

		if (!response.ok) BadDownloadResponseError.throwNew();
		if (response.body === null) MissingBodyError.throwNew();

		const rawContentLength = response.headers.get('Content-Length');
		if (rawContentLength === null) MissingContentLengthHeaderError.throwNew();
		span.setAttribute(httpResponseHeader('content-length'), [rawContentLength]);

		const trimmedContentLength = rawContentLength.trim();
		if (!NUMBER_REGEXP.test(trimmedContentLength)) {
			MissingContentLengthHeaderError.throwNew(trimmedContentLength);
		}

		const contentLength = Number(trimmedContentLength);
		if (!Number.isSafeInteger(contentLength)) {
			MissingContentLengthHeaderError.throwNew(rawContentLength);
		}

		if (contentLength >= limitBytes) {
			AttachmentTooLargeError.throwNew(contentLength, limitBytes);
		}

		return {
			filename,
			title: title ?? null,
			contentType,
			body: response.body,
			size: contentLength,
		};
	});
}
