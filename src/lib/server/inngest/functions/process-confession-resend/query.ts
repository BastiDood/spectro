import { and, eq } from 'drizzle-orm';

import { assertOptional } from '#lib/server/assert.ts';
import type { Interface } from '#lib/server/database/models/index.ts';
import {
	confession,
	createConfessionRecord,
	selectConfession,
} from '#lib/server/inngest/functions/confession-record.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

const SERVICE_NAME = 'inngest.process-confession-resend.query';
const tracer = Tracer.byName(SERVICE_NAME);

export async function loadResendConfession(db: Interface, channelId: bigint, confessionId: bigint) {
	return await tracer.asyncSpan('load-resend-confession', async span => {
		span.setAttributes({
			'spectro.channel.id': channelId.toString(),
			'spectro.confession.id': confessionId.toString(),
		});

		const row = assertOptional(
			await selectConfession(db)
				.where(
					and(
						eq(confession.channelId, channelId),
						eq(confession.confessionId, confessionId),
					),
				)
				.limit(1),
		);
		if (typeof row === 'undefined') {
			span.setAttribute('spectro.confession.found', false);
			return;
		}

		span.setAttributes({
			'spectro.confession.found': true,
			'spectro.confession.approved': row.approvedAt !== null,
			'spectro.confession.attachment.present': row.attachment !== null,
		});

		return createConfessionRecord(row);
	});
}
