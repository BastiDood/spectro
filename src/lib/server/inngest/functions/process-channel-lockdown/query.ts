import { eq } from 'drizzle-orm';

import { UnexpectedRowCountDatabaseError } from '#lib/server/database/errors.ts';
import type { Interface } from '#lib/server/database/models/index.ts';
import * as schema from '#lib/server/database/models/schema.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

const SERVICE_NAME = 'inngest.process-channel-lockdown.query';
const logger = Logger.byName(SERVICE_NAME);
const tracer = Tracer.byName(SERVICE_NAME);

/** @throws {UnexpectedRowCountDatabaseError} If the update affects more than one row. */
export async function disableConfessionChannel(db: Interface, channelId: bigint, disabledAt: Date) {
	return await tracer.asyncSpan('disable-confession-channel', async span => {
		span.setAttributes({
			'spectro.channel.id': channelId.toString(),
			'spectro.channel.disabled_at': disabledAt.toISOString(),
		});

		const { rowCount } = await db
			.update(schema.channel)
			.set({ disabledAt })
			.where(eq(schema.channel.id, channelId));
		if (rowCount !== null) span.setAttribute('spectro.database.affected_row_count', rowCount);
		switch (rowCount) {
			case null:
				return UnexpectedRowCountDatabaseError.throwNew();
			case 0:
				span.setAttribute('spectro.confession_channel.disabled', false);
				logger.debug(
					'Confession channel was not found for disable',
					'spectro.database.confession_channel_disable_missing',
				);
				return false;
			case 1:
				span.setAttribute('spectro.confession_channel.disabled', true);
				return true;
			default:
				return UnexpectedRowCountDatabaseError.throwNew(rowCount);
		}
	});
}
