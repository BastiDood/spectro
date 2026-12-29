import { expect, test } from 'vitest';

import { getLogMode, nameUploads } from './index.ts';

test('adds the batch position before the final extension and keeps single uploads unchanged', () => {
	expect.assertions(2);
	const names = ['SPOILER_resume.pdf', 'SPOILER_resume.pdf', 'archive.tar.gz', 'README'];
	const uploads = names.map((filename, index) => ({
		id: String(index),
		filename,
		title: filename,
		contentType: null,
		url: `https://cdn.discordapp.com/ephemeral-attachments/1/${index}/${filename}`,
		proxyUrl: `https://media.discordapp.net/ephemeral-attachments/1/${index}/${filename}`,
	}));

	const single = uploads.slice(0, 1);
	expect(nameUploads(single, '42')).toStrictEqual(single);
	expect(nameUploads(uploads, '42')).toMatchObject([
		{ filename: 'SPOILER_resume-0.pdf', title: 'SPOILER_resume.pdf' },
		{ filename: 'SPOILER_resume-1.pdf', title: 'SPOILER_resume.pdf' },
		{ filename: 'archive.tar-2.gz', title: 'archive.tar.gz' },
		{ filename: 'README-3', title: 'README' },
	]);
});

test('keeps previously queued uploads anonymous', () => {
	expect.assertions(1);
	const url = 'https://cdn.discordapp.com/ephemeral-attachments/1/7/private.png';
	const upload = {
		id: '7',
		filename: 'private.png',
		url,
		proxyUrl: url,
		contentType: 'image/png',
	};
	expect(nameUploads([upload], '42')).toMatchObject([{ filename: 'confession-42-1.png' }]);
});

test('offers verdict buttons only when approval is required', () => {
	expect.assertions(2);
	expect(getLogMode({ internalId: '9', approvedAt: '2026-05-15T00:00:00.000Z' })).toStrictEqual({
		type: 'published',
	});
	expect(getLogMode({ internalId: '9', approvedAt: null })).toStrictEqual({
		type: 'pending',
		internalId: 9n,
	});
});
