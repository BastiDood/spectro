import { describe, expect, test } from 'vitest';

import { createMessageForm } from '#lib/server/api/discord/message-form.ts';
import { assertDefined, assertSingle } from '#lib/server/assert.ts';
import { forwardUploads, ReplayBuffer } from '#lib/server/confession/transfer.ts';

import {
	AttachmentTooLargeError,
	BadDownloadResponseError,
	prepareDownload,
	MissingBodyError,
	MissingContentLengthHeaderError,
} from './index.ts';

const BINARY = { filename: 'a', contentType: null };
const TEXT = { filename: 'a.txt', contentType: 'text/plain' };

describe(prepareDownload, () => {
	test('forwards the first chunk before the download completes', async () => {
		expect.assertions(2);
		const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
		const writer = writable.getWriter();
		const response = new Response(readable, { headers: { 'Content-Length': '2' } });
		const file = prepareDownload(response, 3, TEXT);
		const replay = new ReplayBuffer();
		const { body } = assertSingle(replay.capture([file]));
		const reader = body.getReader();

		const chunk = Uint8Array.of(1);
		await writer.write(chunk);
		await expect(reader.read()).resolves.toMatchObject({ value: chunk });
		expect(() => replay.take()).toThrow('Incomplete attachment batch.');

		await reader.cancel();
	});

	test('downloads a valid response one byte below the limit', async () => {
		expect.assertions(2);
		const response = createResponse([createChunk(2), createChunk(3)], '5');
		const file = prepareDownload(response, 6, BINARY);
		const { body } = assertSingle(forwardUploads([file]));
		await expect(new Response(body).arrayBuffer()).resolves.toHaveProperty('byteLength', 5);
		expect(response.bodyUsed).toBe(true);
	});

	test('rejects a non-OK response', () => {
		expect.assertions(1);
		const response = createResponse([createChunk(1)], '1', 404);

		expect(() => prepareDownload(response, 5, BINARY)).toThrow(new BadDownloadResponseError());
	});

	test('rejects a null response body', () => {
		expect.assertions(1);
		const response = new Response(null, { headers: { 'Content-Length': '0' } });

		expect(() => prepareDownload(response, 5, BINARY)).toThrow(new MissingBodyError());
	});

	test('rejects a missing Content-Length header', () => {
		expect.assertions(1);
		const response = new Response(createStream([createChunk(1)]));

		expect(() => prepareDownload(response, 5, BINARY)).toThrow(
			new MissingContentLengthHeaderError(),
		);
	});

	test('rejects a malformed Content-Length header', () => {
		expect.assertions(1);
		const response = createResponse([createChunk(1)], '1.5');

		expect(() => prepareDownload(response, 5, BINARY)).toThrow(
			new MissingContentLengthHeaderError('1.5'),
		);
	});

	test('rejects an unsafe-integer Content-Length header', () => {
		expect.assertions(1);
		const response = createResponse([createChunk(1)], '9007199254740992');

		expect(() => prepareDownload(response, 5, BINARY)).toThrow(
			new MissingContentLengthHeaderError('9007199254740992'),
		);
	});

	test('rejects Content-Length at the limit', () => {
		expect.assertions(1);
		const response = createResponse([createChunk(1)], '5');

		expect(() => prepareDownload(response, 5, BINARY)).toThrow(
			new AttachmentTooLargeError(5, 5),
		);
	});

	test.for(['3', '5'])('rejects a stream that disagrees with length %s', async length => {
		expect.assertions(1);
		const file = prepareDownload(createResponse([createChunk(4)], length), 6, TEXT);
		const { body } = assertSingle(forwardUploads([file]));
		await expect(new Response(body).arrayBuffer()).rejects.toThrow(
			length === '3' ? 'Attachment exceeds its declared size.' : 'Incomplete attachment.',
		);
	});

	test('replays each file in selection order even if the second finishes first', async () => {
		expect.assertions(1);
		const replay = new ReplayBuffer();
		const files = replay.capture([
			prepareDownload(createResponse([Uint8Array.of(65)], '1'), 3, BINARY),
			prepareDownload(createResponse([Uint8Array.of(66)], '1'), 3, TEXT),
		]);
		const [first, ...rest] = files;
		const { body: secondBody } = assertSingle(rest);
		await new Response(secondBody).arrayBuffer();
		const { body: firstBody } = assertDefined(first);
		await new Response(firstBody).arrayBuffer();

		const copies = await Promise.all(
			replay.take().map(async ({ name, body }) => [name, await new Response(body).text()]),
		);
		expect(copies).toStrictEqual([
			['a', 'A'],
			['a.txt', 'B'],
		]);
	});

	test('refuses a partial batch even when the first file completed', async () => {
		expect.assertions(2);
		const replay = new ReplayBuffer();
		const uploads = replay.capture([
			prepareDownload(createResponse([createChunk(1)], '1'), 3, BINARY),
			prepareDownload(createResponse([createChunk(1)], '2'), 3, TEXT),
		]);
		await expect(new Response(createMessageForm({}, uploads)).arrayBuffer()).rejects.toThrow(
			'Incomplete attachment.',
		);
		expect(() => replay.take()).toThrow('Incomplete attachment batch.');
	});

	test('replays a partial final chunk without copying the backing buffer', async () => {
		expect.assertions(4);
		const size = 64 * 1024 + 1;
		const bytes = createChunk(size);
		bytes[size - 1] = 42;
		const source = prepareDownload(createResponse([bytes], String(size)), size + 1, BINARY);
		const replay = new ReplayBuffer();
		const { body } = assertSingle(replay.capture([source]));
		await new Response(body).arrayBuffer();

		const { body: copy } = assertSingle(replay.take());
		const reader = copy.getReader();
		const { value: first } = await reader.read();
		const { value: last } = await reader.read();
		expect(first?.byteLength).toBe(size - 1);
		expect(last).toStrictEqual(Uint8Array.of(42));
		expect(last?.buffer).toBe(first?.buffer);
		await expect(reader.read()).resolves.toMatchObject({ done: true });
	});

	test('streams native multipart bytes and replays them only after completion', async () => {
		expect.assertions(10);
		const response = createResponse([Uint8Array.of(65), Uint8Array.of(66, 67)], '3');
		const file = prepareDownload(response, 6, { ...BINARY, title: 'Résumé.pdf' });
		expect(response.bodyUsed).toBe(false);
		const replay = new ReplayBuffer();
		const uploads = replay.capture([file]);
		expect(uploads).toMatchObject([{ type: null }]);
		const first = new Response(createMessageForm({}, uploads));
		const multipart = await first.text();
		expect(multipart).toContain('"title":"Résumé.pdf"');
		expect(multipart).toContain('Content-Type: application/octet-stream');
		expect(multipart).toContain('\r\n\r\nABC\r\n');
		expect(response.bodyUsed).toBe(true);
		const copies = replay.take();
		expect(copies).toMatchObject([{ type: null }]);
		const replayed = await new Response(createMessageForm({}, copies)).text();
		expect(replayed).toContain('"title":"Résumé.pdf"');
		expect(replayed).toContain('\r\n\r\nABC\r\n');
		expect(() => replay.take()).toThrow('No attachment batch to replay.');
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
