import { strictEqual } from 'node:assert/strict';

import { eq } from 'drizzle-orm';

import { DiscordClient } from '#lib/server/api/discord/index.ts';
import { db } from '#lib/server/database/index.ts';
import type { Database } from '#lib/server/database/models/index.ts';
import * as schema from '#lib/server/database/models/schema.ts';
import { inngest } from '#lib/server/inngest/client/index.ts';
import { resolveApprovedChannelThread } from '#lib/server/inngest/functions/approved-thread.ts';
import {
	createConfessionPayload,
	createLogPayload,
} from '#lib/server/inngest/functions/confession-payload.ts';
import { respondToInteraction } from '#lib/server/inngest/functions/interaction-response.ts';
import {
	deliverMessage,
	getUndeliverableReason,
} from '#lib/server/inngest/functions/message-delivery.ts';
import { createConfessionThread } from '#lib/server/inngest/functions/thread-creation.ts';
import { EPHEMERAL } from '#lib/server/models/discord/message/flags.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

import { loadApprovedConfession, loadVerdictConfession } from './query.ts';
import { type ConfessionVerdict, ConfessionVerdictEvent } from './schema.ts';
import {
	type ApprovedConfession,
	assertVerdictAllowed,
	ConfessionVerdictError,
	createApprovedConfession,
	describePendingApproval,
	findLostAttachmentId,
	findUncreatedThread,
	MissingVerdictDispatchConfessionError,
	planThread,
	serializeDeletedLogConfession,
	serializeLoadedApprovedConfession,
	UnavailableApprovedThreadDestinationError,
} from './state.ts';

const SERVICE_NAME = 'inngest.process-confession-verdict';
const logger = Logger.byName(SERVICE_NAME);
const tracer = Tracer.byName(SERVICE_NAME);

export const processConfessionVerdict = inngest.createFunction(
	{
		id: 'discord/interaction.process-confession-verdict',
		name: 'Process Confession Verdict',
		triggers: ConfessionVerdictEvent,
		singleton: {
			key: 'event.data.internalId',
			mode: 'skip',
		},
	},
	async ({ event, step }) => {
		await tracer.asyncSpan('process-confession-verdict-function', async span => {
			const { applicationId, interactionToken } = event.data;
			span.setAttributes({
				'spectro.inngest.event.id': event.id,
				'spectro.inngest.event.name': event.name,
				'spectro.inngest.event.timestamp': event.ts,
				'spectro.inngest.event.data.internal_id': event.data.internalId,
				'spectro.inngest.event.data.application_id': applicationId,
				'spectro.inngest.event.data.interaction_id': event.data.interactionId,
				'spectro.confession.verdict': event.data.verdict,
			});

			const timestamp = new Date(event.ts);
			const internalId = BigInt(event.data.internalId);

			// Create the thread first. If Discord refuses, the confession stays pending and its buttons still work.
			let createdThreadId: string | null = null;
			if (event.data.verdict === 'approve') {
				const plannedThread = await step.run(
					{ id: 'prepare-approval', name: 'Prepare Approval' },
					async () =>
						await recoverVerdictFailure(
							async () => await prepareApproval(db, internalId, timestamp),
						),
				);

				if (typeof plannedThread === 'string') {
					await step.run(
						{
							id: 'send-verdict-failure-follow-up-after-prepare',
							name: 'Send Verdict Failure Follow-up',
						},
						async () => {
							await sendFollowup(DiscordClient, event.data, {
								content: plannedThread,
								operation: 'verdict failure follow-up',
							});
						},
					);
					return;
				}

				if (plannedThread !== null) {
					const threadResult = await step.run(
						{ id: 'create-discord-thread', name: 'Create Discord Thread' },
						async () =>
							await createConfessionThread(
								{
									discord: DiscordClient.ENV,
									logger,
									eventName:
										'spectro.inngest.confession_verdict.thread_creation_failure_recovered.exception',
								},
								plannedThread,
							),
					);

					if (!threadResult.ok) {
						await step.run(
							{
								id: 'send-verdict-failure-follow-up-after-thread',
								name: 'Send Verdict Failure Follow-up',
							},
							async () => {
								await sendFollowup(DiscordClient, event.data, {
									content: describePendingApproval(
										plannedThread,
										threadResult.reason,
									),
									operation: 'verdict failure follow-up',
								});
							},
						);
						return;
					}

					createdThreadId = threadResult.threadId;
				}
			}

			const verdictResult = await step.run(
				{ id: 'submit-verdict', name: 'Submit Confession Verdict' },
				async () =>
					await recoverVerdictFailure(
						async () =>
							await submitConfessionVerdict(db, {
								timestamp,
								internalId,
								moderatorId: event.data.moderatorId,
								verdict: event.data.verdict,
							}),
					),
			);

			if (typeof verdictResult === 'string') {
				await step.run(
					{
						id: 'send-verdict-failure-follow-up',
						name: 'Send Verdict Failure Follow-up',
					},
					async () => {
						await sendFollowup(DiscordClient, event.data, {
							content: verdictResult,
							operation: 'verdict failure follow-up',
						});
					},
				);
				return;
			}

			if (verdictResult !== null) {
				await step.run(
					{ id: 'edit-rejected-log-message', name: 'Edit Rejected Log Message' },
					async () => {
						await respondToInteraction(
							{
								logger,
								operation: 'rejection log message edit',
								eventName:
									'spectro.inngest.confession_verdict.log_message.exception',
							},
							async () =>
								await DiscordClient.editOriginalInteractionResponse(
									applicationId,
									interactionToken,
									createLogPayload(
										verdictResult,
										{
											type: 'verdict-deleted',
											moderatorId: BigInt(event.data.moderatorId),
											timestamp: new Date(event.ts),
										},
										verdictResult.attachment?.url,
									),
								),
						);
					},
				);
				return;
			}

			const loaded = await step.run(
				{ id: 'load-approved-confession', name: 'Load Approved Confession' },
				async () => {
					const loaded = await loadApprovedConfession(db, internalId);
					if (typeof loaded === 'undefined') {
						MissingVerdictDispatchConfessionError.throwNew(event.data.internalId);
					}

					return serializeLoadedApprovedConfession(loaded);
				},
			);

			let approvedThreadId = loaded.pendingThread?.approvedThreadId ?? null;
			if (findUncreatedThread(loaded) !== null) {
				if (createdThreadId === null) {
					UnavailableApprovedThreadDestinationError.throwNew(loaded.confessionId);
				}

				const discordThreadId = BigInt(createdThreadId);
				approvedThreadId = await step.run(
					{ id: 'resolve-approved-thread', name: 'Resolve Approved Thread' },
					async () => {
						const { threadId } = await db.transaction(
							async tx =>
								await resolveApprovedChannelThread(tx, {
									threadId: discordThreadId,
									confessionInternalId: internalId,
								}),
							{ isolationLevel: 'read committed' },
						);
						return threadId.toString();
					},
				);
			}

			const confession = createApprovedConfession(loaded, approvedThreadId);

			const result = await step.run(
				{ id: 'process-confession-verdict', name: 'Process Confession Verdict' },
				async () =>
					await tracer.asyncSpan('process-confession-verdict-step', async span => {
						span.setAttributes({
							'spectro.confession.id': confession.confessionId,
							'spectro.discord.channel.id': confession.publishChannelId,
						});
						const delivery = await deliverMessage(
							{
								logger,
								activity: 'processing confession verdict',
								eventName:
									'spectro.inngest.confession_verdict.discord_message.exception',
							},
							async () =>
								await DiscordClient.ENV.createMessage(
									confession.publishChannelId,
									createConfessionPayload(confession),
									`${event.id}:approval`,
								),
						);
						if (delivery.delivered) {
							const { id, channel_id, timestamp } = delivery.message;
							span.setAttributes({
								'spectro.discord.message.id': id,
								'spectro.discord.channel.id': channel_id,
								'spectro.discord.message.timestamp': timestamp,
							});
							return null;
						}

						const { code, error } = delivery;
						logger.warn(
							`Recovered Discord publish failure code ${code}.`,
							'spectro.inngest.confession_verdict.discord_message_failure_recovered.exception',
							{ attributes: { 'spectro.discord.error.code': code }, error },
						);
						return `${confession.channel.label} #${confession.confessionId} has been approved internally, but ${getUndeliverableReason(code, 'confession channel')}.`;
					}),
			);

			if (result === null) {
				await step.run(
					{
						id: 'edit-approval-log-after-dispatch',
						name: 'Edit Approval Log After Dispatch',
					},
					async () => {
						await editApprovalLog(DiscordClient, event, {
							confession,
							operation: 'approval log message edit',
						});
					},
				);
				return;
			}

			await step.run(
				{
					id: 'edit-approval-log-after-dispatch-failure',
					name: 'Edit Approval Log After Failure',
				},
				async () => {
					await editApprovalLog(DiscordClient, event, {
						confession,
						operation: 'failed approval log message edit',
					});
				},
			);

			await step.run(
				{ id: 'send-failure-follow-up', name: 'Send Failure Follow-up' },
				async () => {
					await sendFollowup(DiscordClient, event.data, {
						content: result,
						operation: 'approval failure follow-up',
					});
				},
			);
		});
	},
);

interface InteractionTarget {
	applicationId: string;
	interactionToken: string;
}

interface Followup {
	content: string;
	operation: string;
}

async function sendFollowup(
	discord: Pick<typeof DiscordClient, 'createFollowupMessage'>,
	{ applicationId, interactionToken }: InteractionTarget,
	{ content, operation }: Followup,
) {
	await respondToInteraction(
		{
			logger,
			operation,
			eventName: 'spectro.inngest.confession_verdict.failure_followup.exception',
		},
		async () =>
			await discord.createFollowupMessage(applicationId, interactionToken, {
				content,
				flags: EPHEMERAL,
			}),
	);
}

interface ApprovalEvent {
	ts: number;
	data: {
		applicationId: string;
		interactionToken: string;
		moderatorId: string;
	};
}

interface ApprovalLogEdit {
	confession: ApprovedConfession;
	operation: string;
}

async function editApprovalLog(
	discord: Pick<typeof DiscordClient, 'editOriginalInteractionResponse'>,
	{ ts, data: { applicationId, interactionToken, moderatorId } }: ApprovalEvent,
	{ confession, operation }: ApprovalLogEdit,
) {
	await respondToInteraction(
		{
			logger,
			operation,
			eventName: 'spectro.inngest.confession_verdict.log_message.exception',
		},
		async () =>
			await discord.editOriginalInteractionResponse(
				applicationId,
				interactionToken,
				createLogPayload(
					confession,
					{
						type: 'verdict-approved',
						moderatorId: BigInt(moderatorId),
						timestamp: new Date(ts),
					},
					confession.attachment?.url,
				),
			),
	);
}

/** Returns the explanation for the moderator if the verdict cannot apply. */
async function recoverVerdictFailure<T>(apply: () => Promise<T>) {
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
async function prepareApproval(db: Database, internalId: bigint, timestamp: Date) {
	const confession = await db.transaction(
		async tx => await loadVerdictConfession(tx, internalId),
		{ isolationLevel: 'read committed' },
	);
	assertVerdictAllowed(confession, 'approve', timestamp);
	return planThread(confession);
}

interface VerdictSubmission {
	timestamp: Date;
	internalId: bigint;
	moderatorId: string;
	verdict: ConfessionVerdict;
}

async function submitConfessionVerdict(
	db: Database,
	{ timestamp, internalId, moderatorId, verdict }: VerdictSubmission,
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
				const confession = await loadVerdictConfession(tx, internalId);
				const lostAttachmentId = findLostAttachmentId(confession);
				if (lostAttachmentId !== null && verdict === 'delete') {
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

				assertVerdictAllowed(confession, verdict, timestamp);

				switch (verdict) {
					case 'approve': {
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
						return serializeDeletedLogConfession(confession, timestamp);
					}
				}
			},
			{ isolationLevel: 'read committed' },
		);
	});
}
