import { expect, test } from 'vitest';

import { resolveLogDownloads } from './index.ts';

const PHOTO = {
	id: '20',
	messageId: '11',
	channelId: '10',
	filename: 'SPOILER_photo.png',
	url: 'https://cdn.discordapp.com/attachments/10/20/SPOILER_photo.png',
	contentType: 'image/png',
	height: null,
	width: null,
};
const file = {
	...PHOTO,
	id: '21',
	filename: 'notes.pdn',
	title: 'Sketch 2.pdn',
	url: 'https://cdn.discordapp.com/attachments/10/21/notes.pdn',
	contentType: null,
};
const MEDIA = { url: 'https://cdn.discordapp.com/attachments/10/20/SPOILER_photo.png?ex=1&hm=a' };
const DOCUMENT = { url: 'https://cdn.discordapp.com/attachments/10/21/notes.pdn?ex=2&hm=b' };
const log = {
	id: '11',
	channel_id: '10',
	components: [{ components: [{ items: [{ media: MEDIA }] }, { file: DOCUMENT }] }],
};

test('uses refreshed URLs in submission order even when the gallery comes first', () => {
	expect.assertions(1);
	expect(resolveLogDownloads(log, [file, PHOTO])).toStrictEqual([
		{ filename: 'notes.pdn', title: 'Sketch 2.pdn', contentType: null, url: DOCUMENT.url },
		{ filename: 'SPOILER_photo.png', title: null, contentType: 'image/png', url: MEDIA.url },
	]);
});

test('rejects the entire batch if a file is missing or belongs to another log', () => {
	expect.assertions(2);
	expect(resolveLogDownloads(log, [PHOTO, { ...file, id: '22' }])).toBeNull();
	expect(resolveLogDownloads(log, [PHOTO, { ...file, messageId: '12' }])).toBeNull();
});
