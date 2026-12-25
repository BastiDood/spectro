import { and, eq, isNotNull } from 'drizzle-orm';

import { AssertionError, assertOptional, assertSingle } from '#lib/server/assert.ts';
import type { Interface, Transaction } from '#lib/server/database/index.ts';
import {
	confession,
	createConfessionRecord,
	type DurableAttachmentRecord,
	selectConfession,
} from '#lib/server/inngest/functions/confession-record.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

const SERVICE_NAME = 'inngest.process-confession-verdict.query';
const tracer = Tracer.byName(SERVICE_NAME);

/** Locks the confession until the transaction ends so that only one verdict applies. */
export async function loadVerdictConfession(tx: Transaction, internalId: bigint) {
	return await tracer.asyncSpan('load-verdict-confession', async span => {
		span.setAttribute('spectro.confession.internal.id', internalId.toString());

		const row = assertSingle(
			await selectConfession(tx)
				.where(eq(confession.internalId, internalId))
				.limit(1)
				.for('update', { of: confession }),
		);

		span.setAttributes({
			'spectro.confession.id': row.confessionId.toString(),
			'spectro.discord.channel.id': row.channelId.toString(),
			'spectro.confession.approved': row.approvedAt !== null,
			'spectro.confession.attachment.present': row.attachment !== null,
		});

		return createConfessionRecord(row);
	});
}

export async function loadApprovedConfession(db: Interface, internalId: bigint) {
	return await tracer.asyncSpan('load-approved-confession', async span => {
		span.setAttribute('spectro.confession.internal.id', internalId.toString());

		const row = assertOptional(
			await selectConfession(db)
				.where(and(eq(confession.internalId, internalId), isNotNull(confession.approvedAt)))
				.limit(1),
		);
		if (typeof row === 'undefined') {
			span.setAttribute('spectro.confession.found', false);
			return;
		}

		span.setAttributes({
			'spectro.confession.found': true,
			'spectro.confession.id': row.confessionId.toString(),
			'spectro.discord.channel.id': row.channelId.toString(),
		});

		const record = createConfessionRecord(row);
		let attachment: DurableAttachmentRecord | null = null;
		if (record.attachment !== null) {
			if (record.attachment.durable === null) {
				AssertionError.throwNew('invalid approved confession: durable attachment missing');
			}
			attachment = record.attachment.durable;
		}
		return { ...record, attachment };
	});
}
