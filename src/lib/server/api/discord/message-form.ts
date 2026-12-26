import type { CreateMessage } from '#lib/server/models/discord/message/index.ts';

// The combined upload must be strictly under 20 decimal MB.
export const UPLOAD_LIMIT_BYTES = 20_000_000;

export interface CreateMessageFile {
	data: ArrayBuffer;
	filename: string;
	contentType: string | null;
}

/** Discord matches each attachment `id` to the `files[id]` part. */
export function createMessageForm(
	payload: Omit<CreateMessage, 'attachments'>,
	files: CreateMessageFile[],
	limitBytes = UPLOAD_LIMIT_BYTES,
) {
	const totalBytes = files.reduce((sum, { data }) => sum + data.byteLength, 0);
	if (totalBytes >= limitBytes) {
		throw new RangeError('Attachments must total less than the upload limit.');
	}

	const form = new FormData();
	form.append(
		'payload_json',
		JSON.stringify({
			...payload,
			attachments: files.map(({ filename }, index) => ({ id: index, filename })),
		} satisfies CreateMessage),
	);

	for (const [index, { data, filename, contentType }] of files.entries()) {
		const options: BlobPropertyBag = {};
		if (contentType !== null) options.type = contentType;
		form.append(`files[${index}]`, new Blob([data], options), filename);
	}

	return form;
}
