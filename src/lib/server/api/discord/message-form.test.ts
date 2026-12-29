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

	test('omits only the matching final extension from the title Discord displays', () => {
		expect.assertions(1);
		const files = [
			{ name: 'confession-90-1.pdn', title: 'Profile.pdn' },
			{ name: 'archive.gz', title: 'Archive.tar.GZ' },
			{ name: 'notes.txt', title: 'Chapter 1.2' },
			{ name: 'README', title: 'Read me' },
		].map(({ name, title }) => ({ ...upload({ text: 'a', name, type: null }), title }));
		const payload = createMessageForm({}, files).get('payload_json');
		assert(typeof payload === 'string');
		expect(JSON.parse(payload)).toStrictEqual({
			attachments: [
				{ id: 0, filename: 'confession-90-1.pdn', title: 'Profile' },
				{ id: 1, filename: 'archive.gz', title: 'Archive.tar' },
				{ id: 2, filename: 'notes.txt', title: 'Chapter 1.2' },
				{ id: 3, filename: 'README', title: 'Read me' },
			],
		});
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
