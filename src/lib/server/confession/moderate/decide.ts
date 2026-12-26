import { strictEqual } from 'node:assert/strict';

import { eq } from 'drizzle-orm';

import { saveDiscordThread } from '#lib/server/confession/save-thread/index.ts';
import type { ConfessionVerdict } from '#lib/server/confession/verdict.ts';
import type { Database } from '#lib/server/database/models/index.ts';
import * as schema from '#lib/server/database/models/schema.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

import { loadVerdictConfession, loadApprovalSubject } from './query.ts';
import {
	assertVerdictAllowed,
	ConfessionVerdictError,
	findLostAttachmentId,
	planThread,
	serializeDeletedLogConfession,
	UnavailableApprovedThreadDestinationError,
} from './state/index.ts';

const SERVICE_NAME = 'inngest.process-confession-verdict';
const logger = Logger.byName(SERVICE_NAME);
const tracer = Tracer.byName(SERVICE_NAME);

/** Returns the explanation for the moderator if the verdict cannot apply. */
export async function recoverVerdictFailure<T>(apply: () => Promise<T>) {
	try {
		return await apply();
	} catch (error) {
		if (!(error instanceof ConfessionVerdictError)) throw error;
		logger.warn(
			'Confession verdict failure returned to the moderator',
			'spectro.inngest.confession_verdict.failure_recovered.exception',
			{ error },
		);

		return error.message;
	}
}

/** @throws {ConfessionVerdictError} If the approval cannot apply. */
export async function prepareApproval(db: Database, internalId: bigint, timestamp: Date) {
	return await tracer.asyncSpan('prepare-approval', async span => {
		span.setAttribute('spectro.confession.internal.id', internalId.toString());

		const confession = await db.transaction(
			async tx => await loadApprovalSubject(tx, internalId),
			{ isolationLevel: 'read committed' },
		);
		assertVerdictAllowed(confession, 'approve', timestamp);

		return planThread(confession);
	});
}

interface VerdictSubmission {
	timestamp: Date;
	internalId: bigint;
	moderatorId: string;
	verdict: ConfessionVerdict;
	/** The Discord thread that was created for this approval, or `null` if it needs none. */
	createdThreadId: bigint | null;
}

export async function submitConfessionVerdict(
	db: Database,
	{ timestamp, internalId, moderatorId, verdict, createdThreadId }: VerdictSubmission,
) {
	return await tracer.asyncSpan('submit-verdict', async span => {
		span.setAttributes({
			'spectro.confession.verdict_at': timestamp.toISOString(),
			'spectro.confession.verdict': verdict,
			'spectro.confession.internal.id': internalId.toString(),
			'spectro.moderator.id': moderatorId,
		});

		return await db.transaction(
			async tx => {
				switch (verdict) {
					case 'approve': {
						const confession = await loadApprovalSubject(tx, internalId);
						assertVerdictAllowed(confession, verdict, timestamp);

						// Approve and save the thread together, so that an approved confession can always publish.
						if (confession.thread?.threadId === null) {
							if (createdThreadId === null) {
								UnavailableApprovedThreadDestinationError.throwNew(
									confession.confessionId.toString(),
								);
							}

							await saveDiscordThread(tx, internalId, createdThreadId);
						}

						const { rowCount } = await tx
							.update(schema.confession)
							.set({ approvedAt: timestamp })
							.where(eq(schema.confession.internalId, internalId));
						strictEqual(rowCount, 1);
						span.setAttributes({
							'spectro.confession.id': confession.confessionId.toString(),
							'spectro.confession.verdict_applied': true,
							'spectro.database.affected_row_count': rowCount,
						});
						logger.info(
							'Confession approved',
							'spectro.inngest.confession_verdict.approved',
							{
								attributes: {
									'spectro.confession.id': confession.confessionId.toString(),
								},
							},
						);

						return null;
					}
					case 'delete': {
						const confession = await loadVerdictConfession(tx, internalId);
						const lostAttachmentId = findLostAttachmentId(confession);
						if (lostAttachmentId !== null) {
							logger.warn(
								'Durable attachment is missing for rejected confession',
								'spectro.inngest.confession_verdict.durable_attachment_missing',
								{
									attributes: {
										'spectro.attachment.id': lostAttachmentId.toString(),
									},
								},
							);
						}

						assertVerdictAllowed(
							{
								approvedAt: confession.approvedAt,
								channel: confession.channel,
								isAttachmentMissing: lostAttachmentId !== null,
							},
							verdict,
							timestamp,
						);

						const { rowCount } = await tx
							.delete(schema.confession)
							.where(eq(schema.confession.internalId, internalId));
						strictEqual(rowCount, 1);
						span.setAttributes({
							'spectro.confession.id': confession.confessionId.toString(),
							'spectro.confession.verdict_applied': true,
							'spectro.database.affected_row_count': rowCount,
						});
						logger.info(
							'Confession rejected',
							'spectro.inngest.confession_verdict.rejected',
							{
								attributes: {
									'spectro.confession.id': confession.confessionId.toString(),
								},
							},
						);

						return serializeDeletedLogConfession(confession);
					}
				}
			},
			{ isolationLevel: 'read committed' },
		);
	});
}
