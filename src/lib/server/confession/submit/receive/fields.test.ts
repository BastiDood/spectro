import { describe, expect, test } from 'vitest';

import { combineMasks } from '#lib/bits.ts';
import {
	COMPONENT_FILE_UPLOAD,
	COMPONENT_LABEL,
	COMPONENT_TEXT_DISPLAY,
	COMPONENT_TEXT_INPUT,
} from '#lib/server/models/discord/message/component/base.ts';
import type { ModalComponents } from '#lib/server/models/discord/message/component/modal/index.ts';
import {
	ATTACH_FILES,
	CREATE_PUBLIC_THREADS,
	MANAGE_THREADS,
	SEND_MESSAGES,
	SEND_MESSAGES_IN_THREADS,
} from '#lib/server/models/discord/permission.ts';

import {
	createSubmission,
	findAttachmentRefusal,
	findPermissionRefusal,
	parseModalFields,
	resolveRequestedAttachments,
} from './fields.ts';

const TITLE = {
	type: COMPONENT_LABEL,
	component: { type: COMPONENT_TEXT_INPUT, custom_id: 'title', value: 'Title' },
} as const;

const CONTENT = {
	type: COMPONENT_LABEL,
	component: { type: COMPONENT_TEXT_INPUT, custom_id: 'content', value: 'hello world' },
} as const;

const UPLOAD = {
	type: COMPONENT_LABEL,
	component: { type: COMPONENT_FILE_UPLOAD, custom_id: 'attachment', values: ['700'] },
} satisfies ModalComponents[number];

const DISCLAIMER = { type: COMPONENT_TEXT_DISPLAY } as const;

describe(parseModalFields, () => {
	test('reads a message', () => {
		expect.assertions(1);
		expect(parseModalFields('message', [CONTENT, UPLOAD, DISCLAIMER])).toStrictEqual({
			content: 'hello world',
			attachmentIds: ['700'],
			threadTitle: null,
		});
	});

	test.for(['new-thread', 'new-thread-reply'] as const)('reads the title of a %s', mode => {
		expect.assertions(1);
		const upload = {
			type: COMPONENT_LABEL,
			component: { type: COMPONENT_FILE_UPLOAD, custom_id: 'attachment' },
		} as const;

		expect(parseModalFields(mode, [TITLE, CONTENT, upload, DISCLAIMER])).toStrictEqual({
			content: 'hello world',
			attachmentIds: [],
			threadTitle: 'Title',
		});
	});

	test('rejects missing and extra components', () => {
		expect.assertions(2);
		expect(() => parseModalFields('message', [CONTENT])).toThrow(
			expect.objectContaining({ code: 'ERR_ASSERTION' }),
		);
		expect(() =>
			parseModalFields('message', [CONTENT, UPLOAD, DISCLAIMER, DISCLAIMER]),
		).toThrow(expect.objectContaining({ code: 'ERR_ASSERTION' }));
	});
});

describe(findPermissionRefusal, () => {
	test('checks thread creation again on submit and requires channel posting only for replies', () => {
		expect.assertions(4);
		const permissions = combineMasks(CREATE_PUBLIC_THREADS, SEND_MESSAGES_IN_THREADS);
		const thread = { mode: 'new-thread', threadId: null } as const;
		expect(findPermissionRefusal(permissions, thread, null)).toBeNull();
		expect(findPermissionRefusal(SEND_MESSAGES, thread, null)).toContain(
			'create public threads',
		);

		const reply = { mode: 'new-thread-reply', threadId: null } as const;
		expect(findPermissionRefusal(permissions, reply, null)).toContain('in this channel');
		expect(
			findPermissionRefusal(combineMasks(permissions, SEND_MESSAGES), reply, null),
		).toBeNull();
	});

	test('requires permission to send messages in a channel', () => {
		expect.assertions(2);
		expect(
			findPermissionRefusal(SEND_MESSAGES, { mode: 'message', threadId: null }, null),
		).toBeNull();
		expect(findPermissionRefusal(0n, { mode: 'message', threadId: null }, null)).toContain(
			'in this channel',
		);
	});

	test('requires permission to send messages in a thread', () => {
		expect.assertions(2);
		expect(
			findPermissionRefusal(
				SEND_MESSAGES_IN_THREADS,
				{ mode: 'message', threadId: '500' },
				false,
			),
		).toBeNull();
		expect(
			findPermissionRefusal(SEND_MESSAGES, { mode: 'message', threadId: '500' }, false),
		).toContain('in this thread');
	});

	test('refuses a thread of unknown state', () => {
		expect.assertions(1);
		expect(
			findPermissionRefusal(
				SEND_MESSAGES_IN_THREADS,
				{ mode: 'message', threadId: '500' },
				null,
			),
		).toContain('cannot confirm');
	});

	test('lets only thread managers post in a locked thread', () => {
		expect.assertions(2);
		expect(
			findPermissionRefusal(
				SEND_MESSAGES_IN_THREADS,
				{ mode: 'message', threadId: '500' },
				true,
			),
		).toContain('locked');
		expect(
			findPermissionRefusal(
				combineMasks(SEND_MESSAGES_IN_THREADS, MANAGE_THREADS),
				{ mode: 'message', threadId: '500' },
				true,
			),
		).toBeNull();
	});
});

describe(findAttachmentRefusal, () => {
	test('requires permission only for an upload', () => {
		expect.assertions(3);
		expect(findAttachmentRefusal(SEND_MESSAGES, [])).toBeNull();
		expect(findAttachmentRefusal(ATTACH_FILES, ['700'])).toBeNull();
		expect(findAttachmentRefusal(SEND_MESSAGES, ['700'])).toBe(
			'You do not have permission to attach files in this channel.',
		);
	});
});

describe(resolveRequestedAttachments, () => {
	const upload = {
		id: '700',
		filename: 'photo.png',
		size: 5,
		url: 'https://cdn.discordapp.com/ephemeral-attachments/1/700/photo.png',
		proxy_url: 'https://media.discordapp.net/ephemeral-attachments/1/700/photo.png',
	};

	test('returns nothing without an upload', () => {
		expect.assertions(1);
		expect(resolveRequestedAttachments([])).toStrictEqual([]);
	});

	test('reads the upload', () => {
		expect.assertions(2);
		const expected = {
			id: '700',
			filename: 'photo.png',
			title: 'photo.png',
			contentType: null,
			url: upload.url,
			proxyUrl: upload.proxy_url,
		};

		expect(resolveRequestedAttachments(['700'], { '700': upload })).toStrictEqual([expected]);

		const image = { ...upload, title: 'Café photo.png', content_type: 'image/png' };

		expect(
			resolveRequestedAttachments(['701', '700'], {
				'700': image,
				'701': { ...upload, id: '701' },
			}),
		).toStrictEqual([
			{ ...expected, id: '701' },
			{
				...expected,
				title: 'Café photo.png',
				contentType: 'image/png',
			},
		]);
	});

	test('accepts one byte under 20 MB and rejects exactly 20 MB', () => {
		expect.assertions(2);
		const size = 19_999_999;

		expect(resolveRequestedAttachments(['700'], { '700': { ...upload, size } })).toBeInstanceOf(
			Array,
		);
		expect(
			resolveRequestedAttachments(['700'], { '700': { ...upload, size: size + 1 } }),
		).toContain('20 MB');
	});

	test('rejects an upload that cannot be used', () => {
		expect.assertions(3);
		const uploads = { '700': upload };
		expect(resolveRequestedAttachments(['700', '701'], uploads)).toContain('missing');
		expect(resolveRequestedAttachments(['700', '700'], uploads)).toContain('different');

		const ids = ['1', '2', '3', '4'];

		expect(
			resolveRequestedAttachments(
				ids,
				Object.fromEntries(ids.map(id => [id, { ...upload, id, size: 5_000_000 }])),
			),
		).toContain('20 MB');
	});
});

describe(createSubmission, () => {
	const author = {
		applicationId: '1',
		interactionId: '2',
		interactionToken: 'token',
		authorId: '3',
	};
	const fields = { content: 'hello world', attachments: [], threadTitle: null };
	const common = { ...author, channelId: '100', content: 'hello world', attachments: [] };
	const channel = { channelId: '100', threadTitle: null };
	const message = {
		mode: 'message',
		channelId: '100',
		threadId: null,
		parentMessageId: '600',
	} as const;

	test('submits a message to a channel', () => {
		expect.assertions(1);
		expect(
			createSubmission({ author, modal: message, fields, current: channel }),
		).toStrictEqual({
			...common,
			mode: 'message',
			threadId: null,
			threadTitle: null,
			parentMessageId: '600',
		});
	});

	test('submits a message to the current thread', () => {
		expect.assertions(1);
		const thread = { channelId: '500', threadTitle: 'Current title' };

		expect(
			createSubmission({
				author,
				modal: { ...message, threadId: '500' },
				fields,
				current: thread,
			}),
		).toStrictEqual({
			...common,
			mode: 'message',
			threadId: '500',
			threadTitle: 'Current title',
			parentMessageId: '600',
		});
	});

	test('rejects a thread that does not match the current channel', () => {
		expect.assertions(2);
		const modal = { ...message, threadId: '500' };

		expect(() =>
			createSubmission({
				author,
				modal,
				fields,
				current: { channelId: '501', threadTitle: 'Title' },
			}),
		).toThrow(expect.objectContaining({ code: 'ERR_ASSERTION' }));
		expect(() =>
			createSubmission({
				author,
				modal,
				fields,
				current: { channelId: '500', threadTitle: null },
			}),
		).toThrow(expect.objectContaining({ code: 'ERR_ASSERTION' }));
	});

	test('submits new threads', () => {
		expect.assertions(2);
		const titled = { ...fields, threadTitle: 'Title' };
		const modal = { channelId: '100', threadId: null, parentMessageId: '600' } as const;

		expect(
			createSubmission({
				author,
				modal: { ...modal, mode: 'new-thread', parentMessageId: null },
				fields: titled,
				current: channel,
			}),
		).toStrictEqual({ ...common, mode: 'new-thread', threadTitle: 'Title' });
		expect(
			createSubmission({
				author,
				modal: { ...modal, mode: 'new-thread-reply' },
				fields: titled,
				current: channel,
			}),
		).toStrictEqual({
			...common,
			mode: 'new-thread-reply',
			threadTitle: 'Title',
			parentMessageId: '600',
		});
	});

	test.for([
		{
			scenario: 'a new thread without a title',
			modal: { mode: 'new-thread', parentMessageId: null },
			threadTitle: null,
		},
		{
			scenario: 'a thread reply without a title',
			modal: { mode: 'new-thread-reply', parentMessageId: '600' },
			threadTitle: null,
		},
	] as const)('rejects $scenario', ({ modal, threadTitle }) => {
		expect.assertions(1);
		expect(() =>
			createSubmission({
				author,
				modal: { ...modal, channelId: '100', threadId: null },
				fields: { ...fields, threadTitle },
				current: channel,
			}),
		).toThrow(expect.objectContaining({ code: 'ERR_ASSERTION' }));
	});
});
