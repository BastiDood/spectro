import { and, eq, isNotNull } from 'drizzle-orm';

import { assertDefined } from '#lib/server/assert.ts';
import { confession, loadConfessionRecord } from '#lib/server/confession/record/index.ts';
import type { Interface, Transaction } from '#lib/server/database/models/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

import { requireDurableAttachment } from './state/index.ts';

const SERVICE_NAME = 'inngest.process-confession-verdict.query';
const tracer = Tracer.byName(SERVICE_NAME);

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
