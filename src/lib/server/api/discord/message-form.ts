import type { CreateMessage } from '#lib/server/models/discord/message/index.ts';

// The combined upload must be strictly under 20 decimal MB.
export const UPLOAD_LIMIT_BYTES = 20_000_000;

/** Discord matches each attachment `id` to the `files[id]` part. */
export function createMessageForm(
	payload: Omit<CreateMessage, 'attachments'>,
	files: File[],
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
			attachments: files.map(({ name }, index) => ({ id: index, filename: name })),
		} satisfies CreateMessage),
	);

	for (const [index, file] of files.entries()) {
		form.append(`files[${index}]`, file);
	}

	return form;
}
