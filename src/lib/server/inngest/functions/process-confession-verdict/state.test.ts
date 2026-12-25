import { describe, expect, test } from 'vitest';

import { AssertionError } from '#lib/server/assert.ts';

import {
	AlreadyApprovedApprovalError,
	assertVerdictAllowed,
	createApprovedConfession,
	describePendingApproval,
	DisabledChannelConfessError,
	findLostAttachmentId,
	findUncreatedThread,
	MissingDurableAttachmentApprovalError,
	planThread,
	requireDurableAttachment,
	serializeDeletedLogConfession,
	serializeLoadedApprovedConfession,
	throwVerdictRefusal,
} from './state.ts';

const DELETED_AT = new Date('2026-05-16T00:00:00.000Z');

const DURABLE = {
	id: 800n,
	filename: 'photo.png',
	contentType: 'image/png',
	url: 'https://cdn.discordapp.com/attachments/400/800/photo.png',
	proxyUrl: 'https://media.discordapp.net/attachments/400/800/photo.png',
	height: 20,
	width: 10,
};

const RECORD = {
	confessionId: 42n,
	channelId: 100n,
	authorId: 200n,
	content: 'hello world',
	createdAt: new Date('2026-05-15T00:00:00.000Z'),
	approvedAt: null,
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

const THREAD = { id: 500n, title: 'Title', parentMessageId: 600n, approvedThreadId: 700n };

const PENDING_THREAD = {
	id: '500',
	title: 'Title',
	parentMessageId: '600',
	approvedThreadId: null,
};

describe(serializeLoadedApprovedConfession, () => {
	test('serializes a plain confession', () => {
		expect.assertions(1);
		expect(serializeLoadedApprovedConfession(RECORD)).toStrictEqual({
			confessionId: '42',
			channelId: '100',
			authorId: '200',
			content: 'hello world',
			createdAt: '2026-05-15T00:00:00.000Z',
			parentMessageId: null,
			channel: { guildId: '300', label: 'Confession', color: null },
			pendingThread: null,
			attachment: null,
		});
	});

	test('serializes the reply, the thread, and the attachment', () => {
		expect.assertions(1);
		expect(
			serializeLoadedApprovedConfession({
				...RECORD,
				parentMessageId: 600n,
				thread: THREAD,
				attachment: DURABLE,
			}),
		).toMatchObject({
			parentMessageId: '600',
			pendingThread: { ...PENDING_THREAD, approvedThreadId: '700' },
			attachment: { ...DURABLE, id: '800' },
		});
	});

	test('keeps a standalone thread without a Discord thread', () => {
		expect.assertions(1);
		const thread = { ...THREAD, parentMessageId: null, approvedThreadId: null };
		expect(serializeLoadedApprovedConfession({ ...RECORD, thread })).toMatchObject({
			pendingThread: { parentMessageId: null, approvedThreadId: null },
		});
	});
});

describe(findUncreatedThread, () => {
	test('finds only a thread that Discord has not created', () => {
		expect.assertions(3);
		expect(findUncreatedThread({ pendingThread: null })).toBeNull();
		expect(findUncreatedThread({ pendingThread: PENDING_THREAD })).toStrictEqual(
			PENDING_THREAD,
		);
		expect(
			findUncreatedThread({ pendingThread: { ...PENDING_THREAD, approvedThreadId: '700' } }),
		).toBeNull();
	});
});

describe(createApprovedConfession, () => {
	const { pendingThread, ...confession } = serializeLoadedApprovedConfession(RECORD);

	test('publishes to the channel without a thread', () => {
		expect.assertions(1);
		expect(createApprovedConfession({ ...confession, pendingThread }, null)).toStrictEqual({
			...confession,
			pendingChannelThreadId: null,
			publishChannelId: '100',
			pendingThreadTitle: null,
			thread: null,
		});
	});

	test('publishes to the approved thread', () => {
		expect.assertions(1);
		expect(
			createApprovedConfession({ ...confession, pendingThread: PENDING_THREAD }, '700'),
		).toStrictEqual({
			...confession,
			pendingChannelThreadId: '500',
			publishChannelId: '700',
			pendingThreadTitle: 'Title',
			thread: { id: '700', title: 'Title' },
		});
	});

	test('has no thread until Discord creates it', () => {
		expect.assertions(1);
		expect(
			createApprovedConfession({ ...confession, pendingThread: PENDING_THREAD }, null),
		).toMatchObject({ pendingThreadTitle: 'Title', publishChannelId: '100', thread: null });
	});
});

describe(findLostAttachmentId, () => {
	test('finds only an attachment without a durable copy', () => {
		expect.assertions(3);
		expect(findLostAttachmentId({ attachment: null })).toBeNull();
		expect(findLostAttachmentId({ attachment: { id: 9n, durable: DURABLE } })).toBeNull();
		expect(findLostAttachmentId({ attachment: { id: 9n, durable: null } })).toBe(9n);
	});
});

describe(serializeDeletedLogConfession, () => {
	test('logs a deleted confession in its channel', () => {
		expect.assertions(1);
		expect(serializeDeletedLogConfession(RECORD, DELETED_AT)).toStrictEqual({
			confessionId: '42',
			channelId: '100',
			publishChannelId: '100',
			authorId: '200',
			content: 'hello world',
			createdAt: '2026-05-16T00:00:00.000Z',
			parentMessageId: null,
			pendingThreadTitle: null,
			channel: { guildId: '300', label: 'Confession', color: null },
			thread: null,
			attachment: null,
		});
	});

	test('names the thread that was never created', () => {
		expect.assertions(1);
		const thread = { ...THREAD, approvedThreadId: null };
		expect(serializeDeletedLogConfession({ ...RECORD, thread }, DELETED_AT)).toMatchObject({
			publishChannelId: '100',
			pendingThreadTitle: 'Title',
			thread: null,
		});
	});

	test('links the thread, the reply, and the attachment', () => {
		expect.assertions(1);
		expect(
			serializeDeletedLogConfession(
				{
					...RECORD,
					parentMessageId: 600n,
					thread: THREAD,
					attachment: { id: 9n, durable: DURABLE },
				},
				DELETED_AT,
			),
		).toMatchObject({
			parentMessageId: '600',
			publishChannelId: '700',
			thread: { id: '700', title: 'Title' },
			attachment: { id: '800' },
		});
	});

	test('omits an attachment without a durable copy', () => {
		expect.assertions(1);
		const record = { ...RECORD, attachment: { id: 9n, durable: null } };
		const { attachment } = serializeDeletedLogConfession(record, DELETED_AT);
		expect(attachment).toBeNull();
	});
});

describe(requireDurableAttachment, () => {
	test('keeps a confession without an attachment', () => {
		expect.assertions(1);
		expect(requireDurableAttachment(RECORD)).toStrictEqual(RECORD);
	});

	test('publishes the durable copy', () => {
		expect.assertions(1);
		expect(
			requireDurableAttachment({ ...RECORD, attachment: { id: 9n, durable: DURABLE } }),
		).toStrictEqual({ ...RECORD, attachment: DURABLE });
	});

	test('rejects an attachment without a durable copy', () => {
		expect.assertions(1);
		expect(() =>
			requireDurableAttachment({ ...RECORD, attachment: { id: 9n, durable: null } }),
		).toThrow(
			new AssertionError(
				'invalid approved confession row: confession attachment missing durable copy',
			),
		);
	});
});

describe(throwVerdictRefusal, () => {
	test.for([
		{
			refusal: { type: 'attachment-missing' },
			error: new MissingDurableAttachmentApprovalError(),
			reason: 'no longer available in the Discord CDN',
		},
		{
			refusal: { type: 'channel-disabled', disabledAt: DELETED_AT },
			error: new DisabledChannelConfessError(DELETED_AT),
			reason: 'temporarily disabled since <t:1778889600:R>',
		},
		{
			refusal: { type: 'already-approved', approvedAt: DELETED_AT },
			error: new AlreadyApprovedApprovalError(DELETED_AT),
			reason: 'already been approved since <t:1778889600:R>',
		},
	] as const)('explains the refusal $refusal.type', ({ refusal, error, reason }) => {
		expect.assertions(2);
		expect(() => throwVerdictRefusal(refusal)).toThrow(error);
		expect(error.message).toContain(reason);
	});
});

describe(assertVerdictAllowed, () => {
	test('allows a verdict on a pending confession', () => {
		expect.assertions(1);
		expect(() => {
			assertVerdictAllowed(RECORD, 'approve', DELETED_AT);
		}).not.toThrow();
	});

	test('refuses to approve but not to delete a lost attachment', () => {
		expect.assertions(2);
		const record = { ...RECORD, attachment: { id: 9n, durable: null } };
		expect(() => {
			assertVerdictAllowed(record, 'approve', DELETED_AT);
		}).toThrow(new MissingDurableAttachmentApprovalError());
		expect(() => {
			assertVerdictAllowed(record, 'delete', DELETED_AT);
		}).not.toThrow();
	});
});

describe(planThread, () => {
	test('plans a thread that Discord has not created', () => {
		expect.assertions(1);
		expect(
			planThread({ ...RECORD, thread: { ...THREAD, approvedThreadId: null } }),
		).toStrictEqual({
			label: 'Confession',
			confessionId: '42',
			channelId: '100',
			parentMessageId: '600',
			title: 'Title',
		});
	});

	test('plans a standalone thread', () => {
		expect.assertions(1);
		const thread = { ...THREAD, parentMessageId: null, approvedThreadId: null };
		expect(planThread({ ...RECORD, thread })).toMatchObject({ parentMessageId: null });
	});

	test('plans nothing without a missing thread', () => {
		expect.assertions(2);
		expect(planThread(RECORD)).toBeNull();
		expect(planThread({ ...RECORD, thread: THREAD })).toBeNull();
	});
});

describe(describePendingApproval, () => {
	test('tells the moderator to approve again', () => {
		expect.assertions(1);
		expect(
			describePendingApproval({ label: 'Confession', confessionId: '42' }, 'it is locked'),
		).toBe(
			'Confession #42 is still pending because it is locked. Please fix this, then approve it again.',
		);
	});
});
