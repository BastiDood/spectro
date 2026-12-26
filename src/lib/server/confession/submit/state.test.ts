import { describe, expect, test } from 'vitest';

import {
	createPublicConfession,
	describeDiscardedSubmission,
	mapConfessionSubmissionChannel,
	moveToThread,
	planSubmissionThread,
	resolveApprovedAt,
	resolveSubmissionDestination,
	serializeCreatedConfession,
} from './state.ts';

const SUBMITTED_AT = new Date('2026-05-15T12:00:00.000Z');
const LATER = new Date('2026-05-15T13:00:00.000Z');

const CHANNEL = {
	guildId: 100n,
	logChannelId: 200n,
	disabledAt: null,
	isApprovalRequired: false,
	label: 'Confession',
	color: null,
};

const COMMON = {
	applicationId: '1',
	interactionToken: 'token',
	interactionId: '2',
	channelId: '300',
	authorId: '400',
	content: 'hello world',
	attachments: [],
};

const MESSAGE = {
	...COMMON,
	mode: 'message',
	threadId: null,
	threadTitle: null,
	parentMessageId: null,
} as const;

const CREATED = {
	createdAt: SUBMITTED_AT,
	channel: CHANNEL,
	parentMessageId: null,
	thread: null,
	internalId: 9n,
	confessionId: 42n,
};

describe(mapConfessionSubmissionChannel, () => {
	test('accepts confessions submitted before the channel was disabled', () => {
		expect.assertions(1);
		const channel = { ...CHANNEL, disabledAt: LATER };
		expect(mapConfessionSubmissionChannel(SUBMITTED_AT, channel)).toStrictEqual(channel);
	});

	test('refuses an unconfigured channel', () => {
		expect.assertions(1);
		expect(mapConfessionSubmissionChannel(SUBMITTED_AT)).toContain('not been set up');
	});

	test.for([
		{
			scenario: 'a channel disabled at that moment',
			channel: { ...CHANNEL, disabledAt: SUBMITTED_AT },
			reason: 'temporarily disabled',
		},
		{
			scenario: 'a channel without a log',
			channel: { ...CHANNEL, logChannelId: null },
			reason: 'configured a confession log',
		},
	])('refuses $scenario', ({ channel, reason }) => {
		expect.assertions(1);
		expect(mapConfessionSubmissionChannel(SUBMITTED_AT, channel)).toContain(reason);
	});
});

describe(resolveSubmissionDestination, () => {
	test('sends a plain message to the channel', () => {
		expect.assertions(1);
		expect(resolveSubmissionDestination(MESSAGE)).toStrictEqual({
			parentMessageId: null,
			thread: null,
		});
	});

	test('replies within an existing thread', () => {
		expect.assertions(1);
		expect(
			resolveSubmissionDestination({
				...MESSAGE,
				threadId: '500',
				threadTitle: 'Title',
				parentMessageId: '600',
			}),
		).toStrictEqual({
			parentMessageId: 600n,
			thread: { title: 'Title', threadId: 500n },
		});
	});

	test('rejects an existing thread without a name', () => {
		expect.assertions(1);
		expect(resolveSubmissionDestination({ ...MESSAGE, threadId: '500' })).toContain(
			'without a thread name',
		);
	});

	test('starts a standalone thread', () => {
		expect.assertions(1);
		expect(
			resolveSubmissionDestination({ ...COMMON, mode: 'new-thread', threadTitle: 'Title' }),
		).toStrictEqual({
			parentMessageId: null,
			thread: { title: 'Title', threadId: null },
		});
	});

	test('starts a thread from a message', () => {
		expect.assertions(1);
		expect(
			resolveSubmissionDestination({
				...COMMON,
				mode: 'new-thread-reply',
				threadTitle: 'Title',
				parentMessageId: '600',
			}),
		).toStrictEqual({
			parentMessageId: 600n,
			thread: { title: 'Title', threadId: null },
		});
	});
});

describe(serializeCreatedConfession, () => {
	test('publishes to the channel without a thread', () => {
		expect.assertions(1);
		expect(serializeCreatedConfession(MESSAGE, CREATED)).toStrictEqual({
			internalId: '9',
			confessionId: '42',
			channelId: '300',
			publishChannelId: '300',
			authorId: '400',
			content: 'hello world',
			createdAt: '2026-05-15T12:00:00.000Z',
			approvedAt: '2026-05-15T12:00:00.000Z',
			parentMessageId: null,
			channel: {
				guildId: '100',
				label: 'Confession',
				color: null,
				logChannelId: '200',
			},
			thread: null,
		});
	});

	test('publishes to the channel until the thread exists', () => {
		expect.assertions(1);
		const thread = { title: 'Title', threadId: null };

		expect(serializeCreatedConfession(MESSAGE, { ...CREATED, thread })).toMatchObject({
			publishChannelId: '300',
			thread,
		});
	});

	test('publishes to an existing thread', () => {
		expect.assertions(1);
		const thread = { title: 'Title', threadId: 500n };

		expect(serializeCreatedConfession(MESSAGE, { ...CREATED, thread })).toMatchObject({
			publishChannelId: '500',
			thread: { title: 'Title', threadId: '500' },
		});
	});

	test('leaves a confession unapproved when its channel requires approval', () => {
		expect.assertions(1);
		const channel = { ...CHANNEL, isApprovalRequired: true };

		expect(
			serializeCreatedConfession(MESSAGE, { ...CREATED, channel, parentMessageId: 600n }),
		).toMatchObject({ approvedAt: null, parentMessageId: '600' });
	});
});

describe(resolveApprovedAt, () => {
	test('approves on submission unless approval is required', () => {
		expect.assertions(2);
		expect(resolveApprovedAt(false, SUBMITTED_AT)).toBe(SUBMITTED_AT);
		expect(resolveApprovedAt(true, SUBMITTED_AT)).toBeNull();
	});
});

describe(planSubmissionThread, () => {
	const waiting = {
		channelId: '300',
		parentMessageId: '600',
		thread: { title: 'Title', threadId: null },
		approvedAt: '2026-05-15T12:00:00.000Z',
	};

	test('plans the thread of an approved confession', () => {
		expect.assertions(1);
		expect(planSubmissionThread(waiting)).toStrictEqual({
			channelId: '300',
			parentMessageId: '600',
			title: 'Title',
		});
	});

	test.for([
		{ scenario: 'the confession has no thread', confession: { ...waiting, thread: null } },
		{
			scenario: 'the thread already exists',
			confession: { ...waiting, thread: { title: 'Title', threadId: '500' } },
		},
		{
			scenario: 'the confession awaits approval',
			confession: { ...waiting, approvedAt: null },
		},
	])('plans nothing when $scenario', ({ confession }) => {
		expect.assertions(1);
		expect(planSubmissionThread(confession)).toBeNull();
	});
});

describe(moveToThread, () => {
	test('publishes to the thread and keeps the submitted title', () => {
		expect.assertions(1);
		const confession = serializeCreatedConfession(MESSAGE, CREATED);

		expect(moveToThread(confession, 'Title', '500')).toStrictEqual({
			...confession,
			publishChannelId: '500',
			thread: { title: 'Title', threadId: '500' },
		});
	});
});

describe(describeDiscardedSubmission, () => {
	test('says that nothing was submitted', () => {
		expect.assertions(1);
		expect(describeDiscardedSubmission('the log channel no longer exists')).toBe(
			'Your confession was not submitted because the log channel no longer exists. Please ask a moderator to fix this, then submit it again.',
		);
	});
});

describe(createPublicConfession, () => {
	test('hides the author and the log channel', () => {
		expect.assertions(2);
		const confession = createPublicConfession(serializeCreatedConfession(MESSAGE, CREATED), []);
		expect(confession).not.toHaveProperty('authorId');
		expect(confession.channel).toStrictEqual({
			label: 'Confession',
			color: null,
		});
	});
});
