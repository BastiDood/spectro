import { describe, expect, test } from 'vitest';

import {
	AttachmentTooLargeError,
	BadDownloadResponseError,
	downloadDiscordAttachment,
	MissingBodyError,
	MissingContentLengthHeaderError,
} from './download.ts';

describe(downloadDiscordAttachment, () => {
	test('downloads a valid response exactly equal to the max size', async () => {
		expect.assertions(1);
		const response = createResponse([createChunk(2), createChunk(3)], '5');

		await expect(downloadDiscordAttachment(response, 5)).resolves.toHaveProperty(
			'byteLength',
			5,
		);
	});

	test('rejects a non-OK response', async () => {
		expect.assertions(1);
		const response = createResponse([createChunk(1)], '1', 404);

		await expect(downloadDiscordAttachment(response, 5)).rejects.toThrow(
			new BadDownloadResponseError(),
		);
	});

	test('rejects a null response body', async () => {
		expect.assertions(1);
		const response = new Response(null, { headers: { 'Content-Length': '0' } });

		await expect(downloadDiscordAttachment(response, 5)).rejects.toThrow(
			new MissingBodyError(),
		);
	});

	test('rejects a missing Content-Length header', async () => {
		expect.assertions(1);
		const response = new Response(createStream([createChunk(1)]));

		await expect(downloadDiscordAttachment(response, 5)).rejects.toThrow(
			new MissingContentLengthHeaderError(),
		);
	});

	test('rejects a malformed Content-Length header', async () => {
		expect.assertions(1);
		const response = createResponse([createChunk(1)], '1.5');

		await expect(downloadDiscordAttachment(response, 5)).rejects.toThrow(
			new MissingContentLengthHeaderError('1.5'),
		);
	});

	test('rejects an unsafe-integer Content-Length header', async () => {
		expect.assertions(1);
		const response = createResponse([createChunk(1)], '9007199254740992');

		await expect(downloadDiscordAttachment(response, 5)).rejects.toThrow(
			new MissingContentLengthHeaderError('9007199254740992'),
		);
	});

	test('rejects over-limit Content-Length', async () => {
		expect.assertions(1);
		const response = createResponse([createChunk(1)], '6');

		await expect(downloadDiscordAttachment(response, 5)).rejects.toThrow(
			new AttachmentTooLargeError(6, 5),
		);
	});

	test('rejects when the stream exceeds the max size', async () => {
		expect.assertions(1);
		const response = createResponse([createChunk(3), createChunk(3)], '5');

		await expect(downloadDiscordAttachment(response, 5)).rejects.toThrow(
			new AttachmentTooLargeError(6, 5),
		);
	});
});

function createResponse(chunks: Uint8Array[], contentLength: string, status = 200) {
	return new Response(createStream(chunks), {
		headers: { 'Content-Length': contentLength },
		status,
	});
}

function createChunk(size: number) {
	return new Uint8Array(size);
}

function createStream(chunks: Uint8Array[]) {
	return new ReadableStream<Uint8Array>({
		start(controller) {
			for (const chunk of chunks) controller.enqueue(chunk);
			controller.close();
		},
	});
}
