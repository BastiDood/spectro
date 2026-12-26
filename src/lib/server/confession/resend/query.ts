import { and, eq } from 'drizzle-orm';

import { confession, loadConfessionRecord } from '#lib/server/confession/record/index.ts';
import type { Interface } from '#lib/server/database/models/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

const SERVICE_NAME = 'inngest.process-confession-resend.query';
const tracer = Tracer.byName(SERVICE_NAME);

export async function loadResendConfession(db: Interface, channelId: bigint, confessionId: bigint) {
	return await tracer.asyncSpan('load-resend-confession', async span => {
		span.setAttributes({
			'spectro.channel.id': channelId.toString(),
			'spectro.confession.id': confessionId.toString(),
		});

		const record = await loadConfessionRecord(
			db,
			and(eq(confession.channelId, channelId), eq(confession.confessionId, confessionId)),
		);
		if (typeof record === 'undefined') {
			span.setAttribute('spectro.confession.found', false);

			return;
		}

		span.setAttributes({
			'spectro.confession.found': true,
			'spectro.confession.approved': record.approvedAt !== null,
			'spectro.confession.attachment.present': record.attachments.length > 0,
		});

		return record;
	});
}
