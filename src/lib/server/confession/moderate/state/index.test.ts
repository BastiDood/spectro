import { describe, expect, test } from 'vitest';

import { AssertionError } from '#lib/server/assert.ts';

import {
	AlreadyApprovedApprovalError,
	assertVerdictAllowed,
	describePendingApproval,
	DisabledChannelConfessError,
	findLostAttachmentId,
	MissingDurableAttachmentApprovalError,
	planThread,
	requireDurableAttachment,
	serializeApprovedConfession,
	serializeDeletedLogConfession,
	throwVerdictRefusal,
	UnavailableApprovedThreadDestinationError,
} from './index.ts';

const DELETED_AT = new Date('2026-05-16T00:00:00.000Z');

const DURABLE = {
	id: 800n,
	channelId: 400n,
	messageId: 401n,
	url: 'https://cdn.discordapp.com/attachments/400/800/photo.png',
	filename: 'photo.png',
	title: 'Trip photo.png',
	contentType: 'image/png',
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
	attachments: [],
};

const THREAD = { title: 'Title', threadId: 700n };

describe(serializeApprovedConfession, () => {
	test('publishes to the channel without a thread', () => {
		expect.assertions(1);
		expect(serializeApprovedConfession(RECORD)).toStrictEqual({
			confessionId: '42',
			channelId: '100',
			publishChannelId: '100',
			authorId: '200',
			content: 'hello world',
			createdAt: '2026-05-15T00:00:00.000Z',
			parentMessageId: null,
			channel: { guildId: '300', label: 'Confession', color: null },
			thread: null,
			attachments: [],
		});
	});

	test('publishes the reply and the attachment to the thread', () => {
		expect.assertions(1);
		expect(
			serializeApprovedConfession({
				...RECORD,
				parentMessageId: 600n,
				thread: THREAD,
				attachments: [DURABLE],
			}),
		).toMatchObject({
			publishChannelId: '700',
			parentMessageId: '600',
			thread: { title: 'Title', threadId: '700' },
			attachments: [
				{
					...DURABLE,
					id: '800',
					channelId: '400',
					messageId: '401',
					url: 'https://cdn.discordapp.com/attachments/400/800/photo.png',
				},
			],
		});
	});

	test('rejects a thread that Discord has not created', () => {
		expect.assertions(1);
		const thread = { ...THREAD, threadId: null };

		expect(() => serializeApprovedConfession({ ...RECORD, thread })).toThrow(
			new UnavailableApprovedThreadDestinationError('42'),
		);
	});
});

describe(findLostAttachmentId, () => {
	test('finds only an attachment without a durable copy', () => {
		expect.assertions(3);
		expect(findLostAttachmentId({ attachments: [] })).toBeNull();
		expect(findLostAttachmentId({ attachments: [{ id: 9n, durable: DURABLE }] })).toBeNull();
		expect(findLostAttachmentId({ attachments: [{ id: 9n, durable: null }] })).toBe(9n);
	});
});

describe(serializeDeletedLogConfession, () => {
	test('preserves the submission timestamp for the deleted log', () => {
		expect.assertions(1);
		expect(serializeDeletedLogConfession(RECORD)).toMatchObject({
			publishChannelId: '100',
			createdAt: '2026-05-15T00:00:00.000Z',
		});
	});

	test('names the thread that was never created', () => {
		expect.assertions(1);
		const thread = { ...THREAD, threadId: null };

		expect(serializeDeletedLogConfession({ ...RECORD, thread })).toMatchObject({
			publishChannelId: '100',
			thread,
		});
	});

	test('keeps the durable copy of an attachment', () => {
		expect.assertions(1);
		const record = { ...RECORD, attachments: [{ id: 9n, durable: DURABLE }] };
		const { attachments } = serializeDeletedLogConfession(record);

		expect(attachments).toStrictEqual([
			{
				...DURABLE,
				id: '800',
				channelId: '400',
				messageId: '401',
				url: 'https://cdn.discordapp.com/attachments/400/800/photo.png',
			},
		]);
	});

	test('omits an attachment without a durable copy', () => {
		expect.assertions(1);
		const record = { ...RECORD, attachments: [{ id: 9n, durable: null }] };
		const { attachments } = serializeDeletedLogConfession(record);
		expect(attachments).toStrictEqual([]);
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
			requireDurableAttachment({ ...RECORD, attachments: [{ id: 9n, durable: DURABLE }] }),
		).toStrictEqual({ ...RECORD, attachments: [DURABLE] });
	});

	test('rejects an attachment without a durable copy', () => {
		expect.assertions(1);
		expect(() =>
			requireDurableAttachment({ ...RECORD, attachments: [{ id: 9n, durable: null }] }),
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
			reason: 'an attachment is missing',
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
			assertVerdictAllowed({ ...RECORD, isAttachmentMissing: false }, 'approve', DELETED_AT);
		}).not.toThrow();
	});

	test('refuses to approve but not to delete a lost attachment', () => {
		expect.assertions(2);
		const record = { ...RECORD, isAttachmentMissing: true };
		expect(() => {
			assertVerdictAllowed(record, 'approve', DELETED_AT);
		}).toThrow(new MissingDurableAttachmentApprovalError());
		expect(() => {
			assertVerdictAllowed(record, 'delete', DELETED_AT);
		}).not.toThrow();
	});
});

describe(planThread, () => {
	test('plans a thread from the message that the confession replies to', () => {
		expect.assertions(1);
		expect(
			planThread({
				...RECORD,
				parentMessageId: 600n,
				thread: { ...THREAD, threadId: null },
			}),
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
		const thread = { ...THREAD, threadId: null };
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
