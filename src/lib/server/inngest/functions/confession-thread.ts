import { ok } from 'node:assert/strict';

import { eq } from 'drizzle-orm';

import { UnexpectedRowCountDatabaseError } from '#lib/server/database/errors.ts';
import type { Interface } from '#lib/server/database/models/index.ts';
import { confessionThread } from '#lib/server/database/models/schema.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

const SERVICE_NAME = 'database';
const tracer = Tracer.byName(SERVICE_NAME);

/**
 * Saves the Discord thread that Spectro created for a confession.
 *
 * @throws {UnexpectedRowCountDatabaseError} If the confession has no `confession_thread` row.
 */
export async function saveDiscordThread(
	db: Interface,
	confessionInternalId: bigint,
	threadId: bigint,
) {
	await tracer.asyncSpan('save-discord-thread', async span => {
		span.setAttributes({
			'spectro.confession.internal.id': confessionInternalId.toString(),
			'spectro.thread.id': threadId.toString(),
		});

		const { rowCount = null } = await db
			.update(confessionThread)
			.set({ threadId })
			.where(eq(confessionThread.confessionInternalId, confessionInternalId));
		ok(rowCount !== null);
		span.setAttribute('spectro.database.affected_row_count', rowCount);

		switch (rowCount) {
			case 1:
				return;
			default:
				return UnexpectedRowCountDatabaseError.throwNew(rowCount);
		}
	});
}
