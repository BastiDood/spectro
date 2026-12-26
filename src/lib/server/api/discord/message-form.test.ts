import { assert, describe, expect, test } from 'vitest';

import { createMessageForm } from './message-form.ts';

describe(createMessageForm, () => {
	test('rejects a batch at the upload limit', () => {
		expect.assertions(2);
		const files = [new File(['ab'], 'a'), new File(['abc'], 'b')];

		expect(() => createMessageForm({}, files, 6)).not.toThrow();
		expect(() => createMessageForm({}, files, 5)).toThrow(RangeError);
	});

	test('matches each attachment to its uploaded file', async () => {
		expect.assertions(3);
		const form = createMessageForm({ content: 'hello world' }, [
			new File(['cat pixels'], 'cat.png', { type: 'image/png' }),
			new File(['dog notes'], 'dog'),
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

		expect({ name: cat.name, type: cat.type, text: await cat.text() }).toStrictEqual({
			name: 'cat.png',
			type: 'image/png',
			text: 'cat pixels',
		});

		const dog = form.get('files[1]');
		assert(dog instanceof File);

		expect({ name: dog.name, type: dog.type, text: await dog.text() }).toStrictEqual({
			name: 'dog',
			type: '',
			text: 'dog notes',
		});
	});
});
