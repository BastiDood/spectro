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
	attachment: null,
};

const THREAD = {
	id: 500n,
	title: 'Requested title',
	parentMessageId: null,
	approvedThreadId: 600n,
};

const ATTACHMENT = {
	id: 700n,
	durable: {
		id: 800n,
		filename: 'photo.png',
		contentType: 'image/png',
		url: 'https://cdn.discordapp.com/attachments/400/800/photo.png',
		proxyUrl: 'https://media.discordapp.net/attachments/400/800/photo.png',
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
			pendingThreadTitle: null,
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
			pendingChannelThreadId: '500',
			thread: { id: '600', title: 'Requested title' },
		});
	});

	test('resends the durable attachment instead of the expired upload', () => {
		expect.assertions(1);
		expect(
			createResendConfessionState(
				{ confessionId: 42n, permissions: ATTACH_FILES },
				{
					...CONFESSION,
					attachment: ATTACHMENT,
				},
			),
		).toMatchObject({ attachment: { id: '800', filename: 'photo.png' } });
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
			confession: { ...CONFESSION, thread: { ...THREAD, approvedThreadId: null } },
			reason: 'pending thread destination',
		},
		{
			scenario: 'a legacy attachment',
			confession: { ...CONFESSION, attachment: { ...ATTACHMENT, durable: null } },
			reason: 'legacy attachment',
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

	test('refuses an attachment when the moderator cannot attach files', () => {
		expect.assertions(1);
		expect(
			createResendConfessionState(
				{ confessionId: 42n, permissions: MANAGE_MESSAGES },
				{
					...CONFESSION,
					attachment: ATTACHMENT,
				},
			),
		).toContain('do not have the permission');
	});
});

describe(describeFailedResend, () => {
	test('says that nothing was resent', () => {
		expect.assertions(1);
		const confession = {
			confessionId: '42',
			channelId: '100',
			pendingChannelThreadId: null,
			pendingThreadTitle: null,
			publishChannelId: '100',
			authorId: '200',
			content: 'hello world',
			createdAt: '2026-05-15T00:00:00.000Z',
			parentMessageId: null,
			channel: { guildId: '300', label: 'Confession', color: null, logChannelId: '400' },
			thread: null,
			attachment: null,
		};
		expect(describeFailedResend(confession, 'the log channel no longer exists')).toBe(
			'Confession #42 was not resent because the log channel no longer exists.',
		);
	});
});
