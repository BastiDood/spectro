import { and, eq, exists, isNull, isNotNull } from 'drizzle-orm';
import * as v from 'valibot';

import { assertDefined, assertSingle } from '#lib/server/assert.ts';
import { confession, loadConfessionRecord } from '#lib/server/confession/record/index.ts';
import type { Interface, Transaction } from '#lib/server/database/models/index.ts';
import {
	channel,
	confessionThread,
	ephemeralAttachment,
	durableAttachment,
} from '#lib/server/database/models/schema.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

import { requireDurableAttachment } from './state/index.ts';

const SERVICE_NAME = 'inngest.process-confession-verdict.query';
const tracer = Tracer.byName(SERVICE_NAME);

const parseMissing = v.parser(v.boolean());

/** Approval needs only the destination and eligibility, even for a full batch of uploads. */
export async function loadApprovalSubject(tx: Transaction, internalId: bigint) {
	return await tracer.asyncSpan('load-approval-subject', async span => {
		span.setAttribute('spectro.confession.internal.id', internalId.toString());
		const missing = tx
			.select({ id: ephemeralAttachment.id })
			.from(ephemeralAttachment)
			.leftJoin(
				durableAttachment,
				eq(ephemeralAttachment.id, durableAttachment.ephemeralAttachmentId),
			)
			.where(
				and(
					eq(ephemeralAttachment.confessionInternalId, internalId),
					isNull(durableAttachment.id),
				),
			);

		const subject = assertSingle(
			await tx
				.select({
					confessionId: confession.confessionId,
					channelId: confession.channelId,
					approvedAt: confession.approvedAt,
					parentMessageId: confession.parentMessageId,
					channel: { label: channel.label, disabledAt: channel.disabledAt },
					thread: { title: confessionThread.title, threadId: confessionThread.threadId },
					isAttachmentMissing: exists(missing).mapWith(parseMissing),
				})
				.from(confession)
				.innerJoin(channel, eq(channel.id, confession.channelId))
				.leftJoin(
					confessionThread,
					eq(confession.internalId, confessionThread.confessionInternalId),
				)
				.where(eq(confession.internalId, internalId))
				.for('update', { of: confession }),
		);

		span.setAttributes({
			'spectro.confession.id': subject.confessionId.toString(),
			'spectro.discord.channel.id': subject.channelId.toString(),
			'spectro.confession.approved': subject.approvedAt !== null,
			'spectro.confession.attachment.missing': subject.isAttachmentMissing,
		});
		return subject;
	});
}

/** Locks the confession until the transaction ends so that only one verdict applies. */
export async function loadVerdictConfession(tx: Transaction, internalId: bigint) {
	return await tracer.asyncSpan('load-verdict-confession', async span => {
		span.setAttribute('spectro.confession.internal.id', internalId.toString());

		const record = assertDefined(
			await loadConfessionRecord(tx, eq(confession.internalId, internalId), 'update'),
		);

		span.setAttributes({
			'spectro.confession.id': record.confessionId.toString(),
			'spectro.discord.channel.id': record.channelId.toString(),
			'spectro.confession.approved': record.approvedAt !== null,
			'spectro.confession.attachment.present': record.attachments.length > 0,
		});

		return record;
	});
}

export async function loadApprovedConfession(db: Interface, internalId: bigint) {
	return await tracer.asyncSpan('load-approved-confession', async span => {
		span.setAttribute('spectro.confession.internal.id', internalId.toString());

		const record = await loadConfessionRecord(
			db,
			and(eq(confession.internalId, internalId), isNotNull(confession.approvedAt)),
		);
		if (typeof record === 'undefined') {
			span.setAttribute('spectro.confession.found', false);

			return;
		}

		span.setAttributes({
			'spectro.confession.found': true,
			'spectro.confession.id': record.confessionId.toString(),
			'spectro.discord.channel.id': record.channelId.toString(),
		});

		return requireDurableAttachment(record);
	});
}
