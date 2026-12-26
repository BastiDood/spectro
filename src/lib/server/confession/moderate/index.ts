import { DiscordClient } from '#lib/server/api/discord/index.ts';
import { escapeMetadata } from '#lib/server/channel/label.ts';
import { createConfessionThread } from '#lib/server/confession/create-thread/index.ts';
import { getUndeliverableReason } from '#lib/server/confession/deliver/index.ts';
import { getLogDownloads, withDownloads } from '#lib/server/confession/download/index.ts';
import { publishConfession } from '#lib/server/confession/publish/index.ts';
import { createLogPayload } from '#lib/server/confession/render/index.ts';
import { forwardUploads } from '#lib/server/confession/transfer.ts';
import { db } from '#lib/server/database/index.ts';
import { inngest } from '#lib/server/inngest/client/index.ts';
import { respondToInteraction } from '#lib/server/interactions/respond/index.ts';
import { EPHEMERAL } from '#lib/server/models/discord/message/flags.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

import { prepareApproval, recoverVerdictFailure, submitConfessionVerdict } from './decide.ts';
import { ConfessionVerdictEvent } from './event.ts';
import { loadApprovedConfession } from './query.ts';
import {
	describePendingApproval,
	MissingVerdictDispatchConfessionError,
	serializeApprovedConfession,
	type SerializedVerdictConfession,
} from './state/index.ts';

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
								createdThreadId:
									createdThreadId === null ? null : BigInt(createdThreadId),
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
									createLogPayload(verdictResult, {
										type: 'verdict-deleted',
										moderatorId: BigInt(event.data.moderatorId),
										timestamp: new Date(event.ts),
									}),
								),
						);
					},
				);

				return;
			}

			const confession = await step.run(
				{ id: 'load-approved-confession', name: 'Load Approved Confession' },
				async () => {
					const loaded = await loadApprovedConfession(db, internalId);
					if (typeof loaded === 'undefined') {
						MissingVerdictDispatchConfessionError.throwNew(event.data.internalId);
					}

					return serializeApprovedConfession(loaded);
				},
			);

			const result = await step.run(
				{ id: 'process-confession-verdict', name: 'Process Confession Verdict' },
				async () =>
					await tracer.asyncSpan('process-confession-verdict-step', async span => {
						span.setAttributes({
							'spectro.confession.id': confession.confessionId,
							'spectro.discord.channel.id': confession.publishChannelId,
						});

						const downloads = await getLogDownloads(
							DiscordClient.ENV,
							confession.attachments,
						);
						if (typeof downloads === 'string') {
							return `The confession was approved, but ${downloads}.`;
						}

						const delivery = await withDownloads(
							fetch,
							downloads,
							async sources =>
								await publishConfession(
									DiscordClient.ENV,
									{
										logger,
										activity: 'processing confession verdict',
										eventName:
											'spectro.inngest.confession_verdict.discord_message.exception',
									},
									{ ...confession, publishedAt: timestamp.toISOString() },
									`${event.id}:approval`,
									forwardUploads(sources),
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

						return `${escapeMetadata(confession.channel.label)} #${confession.confessionId} has been approved internally, but ${getUndeliverableReason(code, 'confession channel')}.`;
					}),
			);

			if (typeof result !== 'string') {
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
				flags: EPHEMERAL,
				allowed_mentions: { parse: [] },
				content,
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
	confession: SerializedVerdictConfession;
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
				createLogPayload(confession, {
					type: 'verdict-approved',
					moderatorId: BigInt(moderatorId),
					timestamp: new Date(ts),
				}),
			),
	);
}
