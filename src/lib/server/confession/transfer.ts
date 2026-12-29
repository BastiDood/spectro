import type { Upload } from '#lib/server/api/discord/message-form.ts';
import type { DownloadSource } from '#lib/server/confession/download/index.ts';

// Undici copies each multipart chunk. Bound the size of that temporary copy.
const REPLAY_CHUNK_BYTES = 64 * 1024;

/** A delivery owns these copies independently of the source requests. */
export class ReplayBuffer {
	#copies: (Upload | null)[] | null = null;

	capture(sources: readonly DownloadSource[]) {
		if (this.#copies !== null) throw new Error('Attachment batch already started.');

		const copies: (Upload | null)[] = Array.from({ length: sources.length }, () => null);
		this.#copies = copies;

		return forwardUploads(sources, (index, file) => {
			copies[index] = file;
		});
	}

	take() {
		const files = this.#copies;
		if (files === null) throw new Error('No attachment batch to replay.');
		if (!files.every(file => file !== null)) throw new Error('Incomplete attachment batch.');

		this.#copies = null;
		return files;
	}
}

/** Validate each source as the first destination pulls it. Only keep fully received copies. */
export function forwardUploads(
	sources: readonly DownloadSource[],
	complete?: (index: number, file: Upload) => void,
) {
	return sources.map(({ filename: name, title, contentType: type, size, body }, index) => {
		let received = 0;
		let copy: Uint8Array<ArrayBuffer> | null = null;

		const stream = body.pipeThrough(
			new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
				transform(chunk, controller) {
					const end = received + chunk.byteLength;
					if (end > size) throw new Error('Attachment exceeds its declared size.');

					if (typeof complete !== 'undefined') {
						copy ??= new Uint8Array(size);
						copy.set(chunk, received);
					}

					received = end;
					controller.enqueue(chunk);
				},
				flush() {
					if (received !== size) throw new Error('Incomplete attachment.');
					if (typeof complete === 'undefined') return;

					complete(index, {
						name,
						title,
						type,
						size,
						body: replayStream(copy ?? new Uint8Array(0)),
					});
				},
			}),
		);

		return { name, title, type, size, body: stream };
	});
}

function replayStream(bytes: Uint8Array<ArrayBuffer>) {
	let offset = 0;

	return new ReadableStream<Uint8Array<ArrayBuffer>>({
		pull(controller) {
			const chunk = bytes.subarray(offset, offset + REPLAY_CHUNK_BYTES);
			if (chunk.byteLength > 0) controller.enqueue(chunk);
			offset += chunk.byteLength;
			if (offset === bytes.byteLength) controller.close();
		},
	});
}
