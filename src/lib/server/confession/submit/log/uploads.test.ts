import { expect, test } from 'vitest';

import { extractDurableAttachmentMetadata } from './uploads.ts';

const PHOTO = {
	id: '7',
	filename: 'a.png',
	contentType: 'image/png',
	url: 'https://cdn.discordapp.com/ephemeral-attachments/1/7/a.png',
};
const pdf = { ...PHOTO, id: '8', filename: 'b.pdf', contentType: 'application/pdf' };
const MEDIA = {
	url: 'https://cdn.discordapp.com/attachments/10/20/a.png?ex=signed#fragment',
	proxy_url: 'https://media.discordapp.net/attachments/10/20/a.png?ex=signed',
	attachment_id: '20',
};
const FILE = {
	attachment_id: '21',
	url: 'https://cdn.discordapp.com/attachments/10/21/b.pdf',
	proxy_url: 'https://media.discordapp.net/attachments/10/21/b.pdf',
};
const message = {
	id: '11',
	channel_id: '10',
	components: [{ components: [{ file: FILE }, { items: [{ media: MEDIA }, { media: MEDIA }] }] }],
};

test('matches a mixed batch by filename and keeps the submitted order across file and gallery components', () => {
	expect.assertions(1);
	expect(extractDurableAttachmentMetadata(message, [PHOTO, pdf])).toMatchObject([
		{
			attachmentId: '7',
			durableAttachment: {
				id: '20',
				url: 'https://cdn.discordapp.com/attachments/10/20/a.png',
				proxyUrl: 'https://media.discordapp.net/attachments/10/20/a.png',
				messageId: '11',
				channelId: '10',
				contentType: 'image/png',
			},
		},
		{
			attachmentId: '8',
			durableAttachment: { id: '21', url: FILE.url, contentType: 'application/pdf' },
		},
	]);
});

test('rejects incomplete uploads and files from outside the moderator log', () => {
	expect.assertions(3);
	expect(() =>
		extractDurableAttachmentMetadata({ ...message, components: [] }, [PHOTO, pdf]),
	).toThrow('Incomplete moderator log uploads');
	expect(() =>
		extractDurableAttachmentMetadata({ ...message, channel_id: '12' }, [PHOTO, pdf]),
	).toThrow('Incomplete moderator log uploads');
	expect(() =>
		extractDurableAttachmentMetadata(
			{ ...message, components: [{ file: { ...MEDIA, url: PHOTO.url } }] },
			[PHOTO],
		),
	).toThrow('Incomplete moderator log uploads');
});
