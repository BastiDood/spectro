import { ok } from 'node:assert/strict';

import { and, eq } from 'drizzle-orm';

import { UnexpectedRowCountDatabaseError } from '#lib/server/database/errors.ts';
import type { Interface } from '#lib/server/database/models/index.ts';
import * as schema from '#lib/server/database/models/schema.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

const SERVICE_NAME = 'database';
const logger = Logger.byName(SERVICE_NAME);
const tracer = Tracer.byName(SERVICE_NAME);

/** @throws {UnexpectedRowCountDatabaseError} If the update affects more than one row. */
export async function resetLogChannel(
	db: Interface,
	{ channelId, logChannelId }: { channelId: bigint; logChannelId: bigint },
) {
	return await tracer.asyncSpan('reset-log-channel', async span => {
		span.setAttribute('spectro.channel.id', channelId.toString());

		const { rowCount = null } = await db
			.update(schema.channel)
			.set({ logChannelId: null })
			.where(
				and(
					eq(schema.channel.id, channelId),
					eq(schema.channel.logChannelId, logChannelId),
				),
			);
		ok(rowCount !== null);
		span.setAttribute('spectro.database.affected_row_count', rowCount);

		switch (rowCount) {
			case 0:
				span.setAttribute('spectro.log_channel.reset', false);
				logger.debug(
					'Log channel was already changed or removed',
					'spectro.database.log_channel_reset_missing',
				);

				return false;
			case 1:
				span.setAttribute('spectro.log_channel.reset', true);

				return true;
			default:
				return UnexpectedRowCountDatabaseError.throwNew(rowCount);
		}
	});
}
