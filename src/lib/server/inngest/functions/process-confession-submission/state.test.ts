import { describe, expect, test } from 'vitest';

import {
	assertConfessionSubmissionChannel,
	createPublicConfession,
	describeDiscardedSubmission,
	findSubmissionRefusal,
	getLogMode,
	InvalidSubmissionChannelStateError,
	mapConfessionSubmissionChannel,
	moveToThread,
	needsDiscordThread,
	resolveApprovedAt,
	resolveSubmissionDestination,
	serializeCreatedConfession,
	serializeRequestedAttachment,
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

const ATTACHMENT = {
	id: '700',
	filename: 'photo.png',
	contentType: 'image/png',
	url: 'https://cdn.discordapp.com/ephemeral-attachments/1/700/photo.png',
	proxyUrl: 'https://media.discordapp.net/ephemeral-attachments/1/700/photo.png',
};

const COMMON = {
	applicationId: '1',
	interactionToken: 'token',
	interactionId: '2',
	channelId: '300',
	authorId: '400',
	content: 'hello world',
	attachment: null,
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
	internalId: 9n,
	confessionId: 42n,
	pendingThread: null,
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

describe(assertConfessionSubmissionChannel, () => {
	test('returns a channel that accepts confessions', () => {
		expect.assertions(1);
		expect(assertConfessionSubmissionChannel('300', SUBMITTED_AT, CHANNEL)).toStrictEqual(
			CHANNEL,
		);
	});

	test('rejects a channel that stopped accepting confessions', () => {
		expect.assertions(1);
		const disabled = { ...CHANNEL, disabledAt: SUBMITTED_AT };
		expect(() => assertConfessionSubmissionChannel('300', SUBMITTED_AT, disabled)).toThrow(
			new InvalidSubmissionChannelStateError('300'),
		);
	});
});

describe(findSubmissionRefusal, () => {
	test('accepts a message to a configured channel', () => {
		expect.assertions(1);
		expect(findSubmissionRefusal(MESSAGE, SUBMITTED_AT, CHANNEL)).toBeNull();
	});

	test('accepts a message to a named thread', () => {
		expect.assertions(1);
		const data = { ...MESSAGE, threadId: '500', threadTitle: 'Title' };
		expect(findSubmissionRefusal(data, SUBMITTED_AT, CHANNEL)).toBeNull();
	});

	test('accepts a new thread', () => {
		expect.assertions(1);
		const data = { ...COMMON, mode: 'new-thread', threadTitle: 'Title' } as const;
		expect(findSubmissionRefusal(data, SUBMITTED_AT, CHANNEL)).toBeNull();
	});

	test('refuses a message to a thread without a name', () => {
		expect.assertions(1);
		const data = { ...MESSAGE, threadId: '500' };
		expect(findSubmissionRefusal(data, SUBMITTED_AT, CHANNEL)).toContain(
			'without a thread name',
		);
	});

	test('explains a refusal of the channel first', () => {
		expect.assertions(1);
		const data = { ...MESSAGE, threadId: '500' };
		expect(findSubmissionRefusal(data, SUBMITTED_AT)).toContain('not been set up');
	});
});

describe(resolveSubmissionDestination, () => {
	test('sends a plain message to the channel', () => {
		expect.assertions(1);
		expect(resolveSubmissionDestination(MESSAGE)).toStrictEqual({
			parentMessageId: null,
			newThreadTitle: null,
			existingThreadId: null,
			existingThreadTitle: null,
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
			newThreadTitle: null,
			existingThreadId: 500n,
			existingThreadTitle: 'Title',
		});
	});

	test('starts a standalone thread', () => {
		expect.assertions(1);
		expect(
			resolveSubmissionDestination({ ...COMMON, mode: 'new-thread', threadTitle: 'Title' }),
		).toStrictEqual({
			parentMessageId: null,
			newThreadTitle: 'Title',
			existingThreadId: null,
			existingThreadTitle: null,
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
			newThreadTitle: 'Title',
			existingThreadId: null,
			existingThreadTitle: null,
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
			pendingChannelThreadId: null,
			publishChannelId: '300',
			authorId: '400',
			content: 'hello world',
			createdAt: '2026-05-15T12:00:00.000Z',
			approvedAt: '2026-05-15T12:00:00.000Z',
			parentMessageId: null,
			pendingThreadTitle: null,
			channel: {
				guildId: '100',
				label: 'Confession',
				color: null,
				logChannelId: '200',
				isApprovalRequired: false,
			},
			thread: null,
			attachment: null,
		});
	});

	test('publishes to the channel until the thread exists', () => {
		expect.assertions(1);
		const pendingThread = { id: 5n, title: 'Title', approved: null };
		expect(serializeCreatedConfession(MESSAGE, { ...CREATED, pendingThread })).toMatchObject({
			pendingChannelThreadId: '5',
			publishChannelId: '300',
			pendingThreadTitle: 'Title',
			thread: null,
		});
	});

	test('publishes to an existing thread', () => {
		expect.assertions(1);
		const pendingThread = { id: 5n, title: 'Title', approved: { threadId: 500n } };
		expect(serializeCreatedConfession(MESSAGE, { ...CREATED, pendingThread })).toMatchObject({
			pendingChannelThreadId: '5',
			publishChannelId: '500',
			pendingThreadTitle: 'Title',
			thread: { id: '500', title: 'Title' },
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

describe(needsDiscordThread, () => {
	const waiting = {
		pendingChannelThreadId: '5',
		thread: null,
		approvedAt: '2026-05-15T12:00:00.000Z',
	};

	test.for([
		{
			scenario: 'an approved confession waits for its thread',
			confession: waiting,
			needed: true,
		},
		{
			scenario: 'the confession has no thread',
			confession: { ...waiting, pendingChannelThreadId: null },
			needed: false,
		},
		{
			scenario: 'the thread already exists',
			confession: { ...waiting, thread: { id: '500', title: 'Title' } },
			needed: false,
		},
		{
			scenario: 'the confession awaits approval',
			confession: { ...waiting, approvedAt: null },
			needed: false,
		},
	])('returns $needed when $scenario', ({ confession, needed }) => {
		expect.assertions(1);
		expect(needsDiscordThread(confession)).toBe(needed);
	});
});

describe(moveToThread, () => {
	test('publishes to the thread under its approved title', () => {
		expect.assertions(1);
		const confession = serializeCreatedConfession(MESSAGE, CREATED);
		const thread = { id: '500', title: 'Approved title' };
		expect(moveToThread(confession, thread)).toStrictEqual({
			...confession,
			publishChannelId: '500',
			pendingThreadTitle: 'Approved title',
			thread,
		});
	});
});

describe(getLogMode, () => {
	test('offers the verdict buttons only when approval is required', () => {
		expect.assertions(2);
		const confession = serializeCreatedConfession(MESSAGE, CREATED);
		expect(getLogMode(confession)).toStrictEqual({ type: 'published' });

		const channel = { ...confession.channel, isApprovalRequired: true };
		expect(getLogMode({ ...confession, channel })).toStrictEqual({
			type: 'pending',
			internalId: 9n,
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

describe(serializeRequestedAttachment, () => {
	test('keeps a missing attachment missing', () => {
		expect.assertions(1);
		expect(serializeRequestedAttachment(null)).toBeNull();
	});

	test('omits an unknown content type', () => {
		expect.assertions(2);
		const { id, filename, url, proxyUrl: proxy_url } = ATTACHMENT;
		expect(serializeRequestedAttachment(ATTACHMENT)).toStrictEqual({
			id,
			filename,
			url,
			proxy_url,
			content_type: 'image/png',
		});
		expect(serializeRequestedAttachment({ ...ATTACHMENT, contentType: null })).toStrictEqual({
			id,
			filename,
			url,
			proxy_url,
		});
	});
});

describe(createPublicConfession, () => {
	test('hides the author and the log channel', () => {
		expect.assertions(2);
		const confession = createPublicConfession(
			serializeCreatedConfession(MESSAGE, CREATED),
			null,
		);
		expect(confession).not.toHaveProperty('authorId');
		expect(confession.channel).toStrictEqual({
			guildId: '100',
			label: 'Confession',
			color: null,
		});
	});
});
