import { describe, expect, test } from 'vitest';

import { ATTACH_FILES, MANAGE_MESSAGES } from '#lib/server/models/discord/permission.ts';

import { createResendConfessionState, describeFailedResend } from './state.ts';

const CONFESSION = {
	confessionId: 42n,
	channelId: 100n,
	authorId: 200n,
	content: 'hello world',
	createdAt: new Date('2026-05-15T00:00:00.000Z'),
	approvedAt: new Date('2026-05-15T01:00:00.000Z'),
	parentMessageId: null,
	channel: {
		guildId: 300n,
		logChannelId: 400n,
		disabledAt: null,
		label: 'Confession',
		color: null,
	},
	thread: null,
	attachments: [],
};

const THREAD = { title: 'Requested title', threadId: 600n };

const ATTACHMENT = {
	id: 700n,
	durable: {
		id: 800n,
		channelId: 400n,
		messageId: 401n,
		url: 'https://cdn.discordapp.com/attachments/400/800/photo.png',
		filename: 'photo.png',
		title: 'Trip photo.png',
		contentType: 'image/png',
		height: 20,
		width: 10,
	},
};

describe(createResendConfessionState, () => {
	test('publishes to the confession channel without a thread', () => {
		expect.assertions(1);
		expect(
			createResendConfessionState(
				{ confessionId: 42n, permissions: MANAGE_MESSAGES },
				CONFESSION,
			),
		).toMatchObject({
			channelId: '100',
			publishChannelId: '100',
			thread: null,
		});
	});

	test('publishes to the approved thread', () => {
		expect.assertions(1);
		expect(
			createResendConfessionState(
				{ confessionId: 42n, permissions: MANAGE_MESSAGES },
				{ ...CONFESSION, thread: THREAD },
			),
		).toMatchObject({
			channelId: '100',
			publishChannelId: '600',
			thread: { title: 'Requested title', threadId: '600' },
		});
	});

	test('resends the durable attachment instead of the expired upload', () => {
		expect.assertions(1);
		expect(
			createResendConfessionState(
				{ confessionId: 42n, permissions: ATTACH_FILES },
				{
					...CONFESSION,
					attachments: [ATTACHMENT],
				},
			),
		).toMatchObject({
			attachments: [
				{
					id: '800',
					filename: 'photo.png',
					title: 'Trip photo.png',
					channelId: '400',
					messageId: '401',
					url: 'https://cdn.discordapp.com/attachments/400/800/photo.png',
				},
			],
		});
	});

	test.for([
		{
			scenario: 'a pending confession',
			confession: { ...CONFESSION, approvedAt: null },
			reason: 'not yet been approved',
		},
		{
			scenario: 'a channel without a log',
			confession: { ...CONFESSION, channel: { ...CONFESSION.channel, logChannelId: null } },
			reason: 'valid confession log channel',
		},
		{
			scenario: 'a thread that Discord never created',
			confession: { ...CONFESSION, thread: { ...THREAD, threadId: null } },
			reason: 'pending thread destination',
		},
		{
			scenario: 'an attachment without a saved copy',
			confession: { ...CONFESSION, attachments: [{ ...ATTACHMENT, durable: null }] },
			reason: 'an attachment is missing',
		},
	])('refuses $scenario', ({ confession, reason }) => {
		expect.assertions(1);
		expect(
			createResendConfessionState(
				{ confessionId: 42n, permissions: ATTACH_FILES },
				confession,
			),
		).toContain(reason);
	});

	test('refuses a confession that does not exist', () => {
		expect.assertions(1);
		expect(
			createResendConfessionState({ confessionId: 42n, permissions: ATTACH_FILES }),
		).toContain('does not exist');
	});

	test.for([
		{ scenario: 'available', attachment: ATTACHMENT },
		{ scenario: 'missing', attachment: { ...ATTACHMENT, durable: null } },
	])(
		'checks permissions before processing an attachment whose copy is $scenario',
		({ attachment }) => {
			expect.assertions(1);
			expect(
				createResendConfessionState(
					{ confessionId: 42n, permissions: MANAGE_MESSAGES },
					{
						...CONFESSION,
						attachments: [attachment],
					},
				),
			).toContain('do not have the permission');
		},
	);
});

describe(describeFailedResend, () => {
	test('says that nothing was resent', () => {
		expect.assertions(1);
		const confession = {
			confessionId: '42',
			channelId: '100',
			publishChannelId: '100',
			authorId: '200',
			content: 'hello world',
			createdAt: '2026-05-15T00:00:00.000Z',
			publishedAt: '2026-05-15T01:00:00.000Z',
			parentMessageId: null,
			channel: { guildId: '300', label: 'Confession', color: null, logChannelId: '400' },
			thread: null,
			attachments: [],
		};

		expect(describeFailedResend(confession, 'the log channel no longer exists')).toBe(
			'Confession #42 was not resent because the log channel no longer exists.',
		);
	});
});
