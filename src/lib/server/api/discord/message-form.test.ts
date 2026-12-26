import { assert, describe, expect, test } from 'vitest';

import { createMessageForm } from './message-form.ts';

describe(createMessageForm, () => {
	test('rejects a batch at the upload limit', () => {
		expect.assertions(2);
		const files = [
			upload({ text: 'ab', name: 'a', type: null }),
			upload({ text: 'abc', name: 'b', type: null }),
		];

		expect(() => createMessageForm({}, files, 6)).not.toThrow();
		expect(() => createMessageForm({}, files, 5)).toThrow(RangeError);
	});

	test('matches each attachment to its uploaded file', async () => {
		expect.assertions(3);
		const form = createMessageForm({ content: 'hello world' }, [
			upload({ text: 'cat pixels', name: 'cat.png', type: 'image/png' }),
			upload({ text: 'dog notes', name: 'dog', type: null }),
		]);

		const payload = form.get('payload_json');
		assert(typeof payload === 'string');

		expect(JSON.parse(payload)).toStrictEqual({
			content: 'hello world',
			attachments: [
				{ id: 0, filename: 'cat.png' },
				{ id: 1, filename: 'dog' },
			],
		});

		const cat = form.get('files[0]');
		assert(cat instanceof File);

		expect({
			name: cat.name,
			type: cat.type,
			text: await new Response(cat.stream()).text(),
		}).toStrictEqual({
			name: 'cat.png',
			type: 'image/png',
			text: 'cat pixels',
		});

		const dog = form.get('files[1]');
		assert(dog instanceof File);

		expect({ name: dog.name, text: await new Response(dog.stream()).text() }).toStrictEqual({
			name: 'dog',
			text: 'dog notes',
		});
	});
});

function upload({ text, name, type }: { text: string; name: string; type: string | null }) {
	const blob = new Blob([text]);
	return { name, type, size: blob.size, body: blob.stream() };
}
