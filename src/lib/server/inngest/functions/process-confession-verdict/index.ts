import { strictEqual } from 'node:assert/strict';

import { eq } from 'drizzle-orm';

import { DiscordClient } from '#lib/server/api/discord.ts';
import { type Database, db } from '#lib/server/database/index.ts';
import * as schema from '#lib/server/database/models/index.ts';
import { inngest } from '#lib/server/inngest/client/index.ts';
import { resolveApprovedChannelThread } from '#lib/server/inngest/functions/approved-thread.ts';
import {
	createConfessionPayload,
	createLogPayload,
} from '#lib/server/inngest/functions/confession-payload.ts';
import { respondToInteraction } from '#lib/server/inngest/functions/interaction-response.ts';
import {
	deliverMessage,
	getUndeliverableMessage,
} from '#lib/server/inngest/functions/message-delivery.ts';
import { createConfessionThread } from '#lib/server/inngest/functions/thread-creation.ts';
import { EPHEMERAL } from '#lib/server/models/discord/message/flags.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

import { findVerdictRefusal, type VerdictRefusal } from './decide.ts';
import { loadApprovedConfession, loadVerdictConfession } from './query.ts';
import { type ConfessionVerdict, ConfessionVerdictEvent } from './schema.ts';
import {
	AlreadyApprovedApprovalError,
	type ApprovedConfession,
	ConfessionVerdictError,
	DisabledChannelConfessError,
	MissingDurableAttachmentApprovalError,
	MissingVerdictDispatchConfessionError,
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

			const verdictResult = await step.run(
				{ id: 'submit-verdict', name: 'Submit Confession Verdict' },
				async () =>
					await submitConfessionVerdict(db, {
						timestamp: new Date(event.ts),
						internalId: BigInt(event.data.internalId),
						moderatorId: event.data.moderatorId,
						verdict: event.data.verdict,
					}),
			);

			if (typeof verdictResult === 'string') {
				await step.run(
					{
						id: 'send-verdict-failure-follow-up',
						name: 'Send Verdict Failure Follow-up',
					},
					async () => {
						await respondToInteraction(
							{
								logger,
								operation: 'verdict failure follow-up',
								eventName:
									'spectro.inngest.confession_verdict.failure_followup.exception',
							},
							async () =>
								await DiscordClient.createFollowupMessage(
									applicationId,
									interactionToken,
									{ content: verdictResult, flags: EPHEMERAL },
								),
						);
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
					const loaded = await loadApprovedConfession(db, BigInt(event.data.internalId));
					if (typeof loaded === 'undefined') {
						MissingVerdictDispatchConfessionError.throwNew(event.data.internalId);
					}

					return serializeLoadedApprovedConfession(loaded);
				},
			);

			let resolvedThreadId: string | null = null;
			let pendingChannelThreadId: string | null = null;
			let pendingThreadTitle: string | null = null;
			let thread: ApprovedConfession['thread'] = null;
			if (loaded.pendingThread !== null) {
				const { pendingThread } = loaded;
				pendingChannelThreadId = pendingThread.id;
				pendingThreadTitle = pendingThread.title;
				resolvedThreadId = pendingThread.approvedThreadId;

				if (resolvedThreadId === null) {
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
								{
									label: loaded.channel.label,
									confessionId: loaded.confessionId,
									channelId: loaded.channelId,
									parentMessageId: pendingThread.parentMessageId,
									title: pendingThread.title,
								},
							),
					);

					if (!threadResult.ok) {
						UnavailableApprovedThreadDestinationError.throwNew(loaded.confessionId);
					}

					resolvedThreadId = await step.run(
						{ id: 'resolve-approved-thread', name: 'Resolve Approved Thread' },
						async () => {
							const { threadId } = await db.transaction(
								async tx =>
									await resolveApprovedChannelThread(tx, {
										threadId: BigInt(threadResult.threadId),
										confessionInternalId: BigInt(event.data.internalId),
									}),
								{ isolationLevel: 'read committed' },
							);
							return threadId.toString();
						},
					);
				}

				thread = {
					id: resolvedThreadId,
					title: pendingThread.title,
				};
			}

			const confession: ApprovedConfession = {
				confessionId: loaded.confessionId,
				channelId: loaded.channelId,
				pendingChannelThreadId,
				publishChannelId: resolvedThreadId ?? loaded.channelId,
				authorId: loaded.authorId,
				content: loaded.content,
				createdAt: loaded.createdAt,
				parentMessageId: loaded.parentMessageId,
				pendingThreadTitle,
				channel: loaded.channel,
				thread,
				attachment: loaded.attachment,
			};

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
						return getUndeliverableMessage(code, {
							label: confession.channel.label,
							confessionId: confession.confessionId,
							channel: 'confession channel',
							status: 'approved internally',
						});
					}),
			);

			if (result === null) {
				await step.run(
					{
						id: 'edit-approval-log-after-dispatch',
						name: 'Edit Approval Log After Dispatch',
					},
					async () => {
						await editApprovalLog(
							DiscordClient,
							event,
							confession,
							'approval log message edit',
						);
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
					await editApprovalLog(
						DiscordClient,
						event,
						confession,
						'failed approval log message edit',
					);
				},
			);

			await step.run(
				{ id: 'send-failure-follow-up', name: 'Send Failure Follow-up' },
				async () => {
					await respondToInteraction(
						{
							logger,
							operation: 'approval failure follow-up',
							eventName:
								'spectro.inngest.confession_verdict.failure_followup.exception',
						},
						async () =>
							await DiscordClient.createFollowupMessage(
								applicationId,
								interactionToken,
								{ content: result, flags: EPHEMERAL },
							),
					);
				},
			);
		});
	},
);

interface ApprovalEvent {
	ts: number;
	data: {
		applicationId: string;
		interactionToken: string;
		moderatorId: string;
	};
}

async function editApprovalLog(
	discord: Pick<typeof DiscordClient, 'editOriginalInteractionResponse'>,
	{ ts, data: { applicationId, interactionToken, moderatorId } }: ApprovalEvent,
	confession: ApprovedConfession,
	operation: string,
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
	try {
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
					const { attachment } = confession;
					let isAttachmentMissing = false;
					if (attachment?.durable === null) {
						isAttachmentMissing = true;
						if (verdict === 'delete') {
							logger.warn(
								'Durable attachment is missing for rejected confession',
								'spectro.inngest.confession_verdict.durable_attachment_missing',
								{
									attributes: {
										'spectro.attachment.id': attachment.id.toString(),
									},
								},
							);
						}
					}

					const refusal = findVerdictRefusal(
						{ ...confession, isAttachmentMissing },
						verdict,
						timestamp,
					);
					if (refusal !== null) throwVerdictRefusal(refusal);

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

/** @throws {ConfessionVerdictError} Always, to roll back the transaction. */
function throwVerdictRefusal(refusal: VerdictRefusal): never {
	switch (refusal.type) {
		case 'attachment-missing':
			return MissingDurableAttachmentApprovalError.throwNew();
		case 'channel-disabled':
			return DisabledChannelConfessError.throwNew(refusal.disabledAt);
		case 'already-approved':
			return AlreadyApprovedApprovalError.throwNew(refusal.approvedAt);
	}
}
