import { extname } from 'node:path';

import { UPLOAD_LIMIT_BYTES } from '#lib/server/models/discord/attachment/index.ts';
import type {
	CreateMessage,
	CreateMessageAttachment,
} from '#lib/server/models/discord/message/index.ts';

/** Discord matches each attachment `id` to the `files[id]` part. */
export function createMessageForm(
	payload: Omit<CreateMessage, 'attachments'>,
	files: readonly Upload[],
	limitBytes = UPLOAD_LIMIT_BYTES,
) {
	const totalBytes = files.reduce((sum, { size }) => sum + size, 0);
	if (totalBytes >= limitBytes) {
		throw new RangeError('Attachments must total less than the upload limit.');
	}

	const form = new FormData();
	form.append(
		'payload_json',
		JSON.stringify({
			...payload,
			attachments: files.map(({ name, title }, id) => {
				const attachment: CreateMessageAttachment = { id, filename: name };
				if (typeof title === 'string') attachment.title = attachmentTitle(name, title);
				return attachment;
			}),
		} satisfies CreateMessage),
	);

	for (const [index, file] of files.entries()) {
		form.append(`files[${index}]`, new MultipartFile(file));
	}

	return form;
}

/** Discord displays the file extension after the attachment title. */
function attachmentTitle(filename: string, title: string) {
	const extension = extname(filename);
	if (extension === '' || title.length <= extension.length) return title;
	return title.toLowerCase().endsWith(extension.toLowerCase())
		? title.slice(0, -extension.length)
		: title;
}

export interface Upload {
	readonly name: string;
	readonly title?: string | null;
	readonly type: string | null;
	readonly size: number;
	readonly body: ReadableStream<Uint8Array<ArrayBuffer>>;
}

/** Only the multipart encoder sees this adapter. It reads size and streams the body once. */
class MultipartFile extends File {
	readonly #upload: Upload;

	constructor(upload: Upload) {
		super([], upload.name, upload.type === null ? {} : { type: upload.type });
		this.#upload = upload;
	}

	override get size() {
		return this.#upload.size;
	}

	override stream() {
		return this.#upload.body;
	}
}
