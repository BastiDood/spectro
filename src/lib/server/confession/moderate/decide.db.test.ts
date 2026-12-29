import { describe, expect } from 'vitest';

import { assertSingle } from '#lib/server/assert.ts';
import { test } from '#lib/server/database/fixture.ts';
import type { Transaction } from '#lib/server/database/models/index.ts';
import * as schema from '#lib/server/database/models/schema.ts';

import { prepareApproval, submitConfessionVerdict } from './decide.ts';
import { loadApprovedConfession } from './query.ts';
import {
	AlreadyApprovedApprovalError,
	DisabledChannelConfessError,
	MissingDurableAttachmentApprovalError,
	UnavailableApprovedThreadDestinationError,
} from './state/index.ts';

const CREATED_AT = new Date('2026-05-15T00:00:00.000Z');
const DECIDED_AT = new Date('2026-05-16T00:00:00.000Z');
const LATER = new Date('2026-05-17T00:00:00.000Z');

describe(submitConfessionVerdict, () => {
	test('approves once after every attachment has a durable copy', async ({ tx, channel }) => {
		expect.assertions(5);
		const { internalId } = await insertPendingConfession(tx, channel.id);

		await tx.insert(schema.ephemeralAttachment).values([
			{
				id: 700n,
				confessionInternalId: internalId,
				position: 1,
				filename: 'second.png',
				url: 'https://cdn.discordapp.com/ephemeral-attachments/1/700/second.png',
				proxyUrl: 'https://media.discordapp.net/ephemeral-attachments/1/700/second.png',
			},
			{
				id: 701n,
				confessionInternalId: internalId,
				position: 0,
				filename: 'first.png',
				url: 'https://cdn.discordapp.com/ephemeral-attachments/1/701/first.png',
				proxyUrl: 'https://media.discordapp.net/ephemeral-attachments/1/701/first.png',
			},
		]);
		await tx.insert(schema.durableAttachment).values({
			ephemeralAttachmentId: 701n,
			id: 801n,
			messageId: 900n,
			channelId: 200n,
			filename: 'first.png',
			url: 'https://cdn.discordapp.com/attachments/200/801/first.png',
			proxyUrl: 'https://media.discordapp.net/attachments/200/801/first.png',
		});

		const approval = {
			internalId,
			moderatorId: '500',
			verdict: 'approve',
			createdThreadId: null,
		} as const;

		await expect(loadApprovedConfession(tx, internalId)).resolves.toBeUndefined();
		await expect(
			submitConfessionVerdict(tx, { ...approval, timestamp: DECIDED_AT }),
		).rejects.toThrow(new MissingDurableAttachmentApprovalError());
		await tx.insert(schema.durableAttachment).values({
			ephemeralAttachmentId: 700n,
			id: 800n,
			messageId: 900n,
			channelId: 200n,
			filename: 'second.png',
			title: 'Trip photo.png',
			url: 'https://cdn.discordapp.com/attachments/200/800/second.png',
			proxyUrl: 'https://media.discordapp.net/attachments/200/800/second.png',
		});
		await expect(
			submitConfessionVerdict(tx, { ...approval, timestamp: DECIDED_AT }),
		).resolves.toBeNull();
		await expect(
			submitConfessionVerdict(tx, { ...approval, timestamp: LATER }),
		).rejects.toThrow(new AlreadyApprovedApprovalError(DECIDED_AT));
		await expect(loadApprovedConfession(tx, internalId)).resolves.toMatchObject({
			confessionId: 42n,
			approvedAt: DECIDED_AT,
			attachments: [
				{ id: 801n, title: null },
				{ id: 800n, title: 'Trip photo.png' },
			],
		});
	});

	test('deletes only the rejected confession', async ({ tx, channel }) => {
		expect.assertions(2);
		const { internalId, ...values } = await insertPendingConfession(tx, channel.id);
		const others = await tx
			.insert(schema.confession)
			.values({ ...values, confessionId: 43n })
			.returning();

		await tx.insert(schema.ephemeralAttachment).values({
			id: 700n,
			confessionInternalId: internalId,
			position: 0,
			filename: 'photo.png',
			url: 'https://cdn.discordapp.com/ephemeral-attachments/1/700/photo.png',
			proxyUrl: 'https://media.discordapp.net/ephemeral-attachments/1/700/photo.png',
		});
		await expect(
			submitConfessionVerdict(tx, {
				internalId,
				moderatorId: '500',
				verdict: 'delete',
				createdThreadId: null,
				timestamp: DECIDED_AT,
			}),
		).resolves.toMatchObject({ confessionId: '42', content: 'hello world' });
		await expect(tx.select().from(schema.confession)).resolves.toStrictEqual(others);
	});

	test('keeps a confession when its channel is disabled', async ({ tx, channel }) => {
		expect.assertions(2);
		const pending = await insertPendingConfession(tx, channel.id);

		await tx.update(schema.channel).set({ disabledAt: CREATED_AT });
		await expect(
			submitConfessionVerdict(tx, {
				internalId: pending.internalId,
				moderatorId: '500',
				verdict: 'delete',
				createdThreadId: null,
				timestamp: DECIDED_AT,
			}),
		).rejects.toThrow(new DisabledChannelConfessError(CREATED_AT));
		await expect(tx.select().from(schema.confession)).resolves.toStrictEqual([pending]);
	});
});

describe('approval of a new thread', () => {
	test('saves the thread together with the approval', async ({ tx, channel }) => {
		expect.assertions(1);
		const { internalId } = await insertPendingConfession(tx, channel.id);

		await tx
			.insert(schema.confessionThread)
			.values({ confessionInternalId: internalId, title: 'Title' });
		await submitConfessionVerdict(tx, {
			internalId,
			moderatorId: '500',
			verdict: 'approve',
			createdThreadId: 600n,
			timestamp: DECIDED_AT,
		});
		await expect(loadApprovedConfession(tx, internalId)).resolves.toMatchObject({
			approvedAt: DECIDED_AT,
			thread: { title: 'Title', threadId: 600n },
		});
	});

	test('keeps the confession pending without its thread', async ({ tx, channel }) => {
		expect.assertions(2);
		const pending = await insertPendingConfession(tx, channel.id);

		await tx
			.insert(schema.confessionThread)
			.values({ confessionInternalId: pending.internalId, title: 'Title' });
		await expect(
			submitConfessionVerdict(tx, {
				internalId: pending.internalId,
				moderatorId: '500',
				verdict: 'approve',
				createdThreadId: null,
				timestamp: DECIDED_AT,
			}),
		).rejects.toThrow(new UnavailableApprovedThreadDestinationError('42'));
		await expect(tx.select().from(schema.confession)).resolves.toStrictEqual([pending]);
	});

	test('keeps a shared Discord thread after another confession is deleted', async ({
		tx,
		channel,
	}) => {
		expect.assertions(1);
		const { internalId: opener, ...values } = await insertPendingConfession(tx, channel.id);
		const { internalId: other } = assertSingle(
			await tx
				.insert(schema.confession)
				.values({ ...values, confessionId: 43n })
				.returning(),
		);

		await tx.insert(schema.confessionThread).values([
			{ confessionInternalId: opener, title: 'Opened by hand', threadId: 600n },
			{ confessionInternalId: other, title: 'Requested' },
		]);

		const verdict = { moderatorId: '500', timestamp: DECIDED_AT };

		await submitConfessionVerdict(tx, {
			...verdict,
			internalId: other,
			verdict: 'approve',
			createdThreadId: 600n,
		});
		await submitConfessionVerdict(tx, {
			...verdict,
			internalId: opener,
			verdict: 'delete',
			createdThreadId: null,
		});
		await expect(loadApprovedConfession(tx, other)).resolves.toMatchObject({
			thread: { title: 'Requested', threadId: 600n },
		});
	});
});

describe(prepareApproval, () => {
	test('plans the thread but leaves the confession pending', async ({ tx, channel }) => {
		expect.assertions(2);
		const pending = await insertPendingConfession(tx, channel.id);

		await tx
			.insert(schema.confessionThread)
			.values({ confessionInternalId: pending.internalId, title: 'Title' });
		await expect(prepareApproval(tx, pending.internalId, DECIDED_AT)).resolves.toStrictEqual({
			label: 'Confession',
			confessionId: '42',
			channelId: '300',
			parentMessageId: null,
			title: 'Title',
		});
		await expect(tx.select().from(schema.confession)).resolves.toStrictEqual([pending]);
	});
});

/** Inserts a confession that waits for a moderator. */
async function insertPendingConfession(tx: Transaction, channelId: bigint) {
	return assertSingle(
		await tx
			.insert(schema.confession)
			.values({
				channelId,
				confessionId: 42n,
				createdAt: CREATED_AT,
				approvedAt: null,
				authorId: 400n,
				content: 'hello world',
			})
			.returning(),
	);
}
