import { describe, expect } from 'vitest';

import { assertSingle } from '#lib/server/assert.ts';
import { test } from '#lib/server/database/fixture.ts';
import type { Transaction } from '#lib/server/database/models/index.ts';
import * as schema from '#lib/server/database/models/schema.ts';

import { loadApprovedConfession } from './query.ts';
import { AlreadyApprovedApprovalError, DisabledChannelConfessError } from './state.ts';
import { prepareApproval, submitConfessionVerdict } from './submit.ts';

const CREATED_AT = new Date('2026-05-15T00:00:00.000Z');
const DECIDED_AT = new Date('2026-05-16T00:00:00.000Z');
const LATER = new Date('2026-05-17T00:00:00.000Z');

describe(submitConfessionVerdict, () => {
	test('approves a confession only once', async ({ tx, channel }) => {
		expect.assertions(4);
		const { internalId } = await insertPendingConfession(tx, channel.id);
		const approval = { internalId, moderatorId: '500', verdict: 'approve' } as const;
		await expect(loadApprovedConfession(tx, internalId)).resolves.toBeUndefined();
		await expect(
			submitConfessionVerdict(tx, { ...approval, timestamp: DECIDED_AT }),
		).resolves.toBeNull();
		await expect(
			submitConfessionVerdict(tx, { ...approval, timestamp: LATER }),
		).rejects.toThrow(new AlreadyApprovedApprovalError(DECIDED_AT));
		await expect(loadApprovedConfession(tx, internalId)).resolves.toMatchObject({
			confessionId: 42n,
			approvedAt: DECIDED_AT,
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
			filename: 'photo.png',
			url: 'https://cdn.discordapp.com/ephemeral-attachments/1/700/photo.png',
			proxyUrl: 'https://media.discordapp.net/ephemeral-attachments/1/700/photo.png',
		});
		await expect(
			submitConfessionVerdict(tx, {
				internalId,
				moderatorId: '500',
				verdict: 'delete',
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
				timestamp: DECIDED_AT,
			}),
		).rejects.toThrow(new DisabledChannelConfessError(CREATED_AT));
		await expect(tx.select().from(schema.confession)).resolves.toStrictEqual([pending]);
	});
});

describe(prepareApproval, () => {
	test('plans the thread but leaves the confession pending', async ({ tx, channel }) => {
		expect.assertions(2);
		const pending = await insertPendingConfession(tx, channel.id);
		const { id: pendingChannelThreadId } = assertSingle(
			await tx
				.insert(schema.pendingChannelThread)
				.values({ channelId: pending.channelId, kind: 'new-thread' })
				.returning(),
		);
		await tx.insert(schema.pendingChannelThreadTitle).values({
			confessionInternalId: pending.internalId,
			pendingChannelThreadId,
			title: 'Title',
		});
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
