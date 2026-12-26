import { DiscordClient } from '#lib/server/api/discord/index.ts';
import { db } from '#lib/server/database/index.ts';
import type { Database } from '#lib/server/database/models/index.ts';
import { inngest } from '#lib/server/inngest/client/index.ts';
import { createConfessionPayload } from '#lib/server/inngest/functions/confession-payload.ts';
import { saveDiscordThread } from '#lib/server/inngest/functions/confession-thread.ts';
import { respondToInteraction } from '#lib/server/inngest/functions/interaction-response.ts';
import { resetLogChannel } from '#lib/server/inngest/functions/log-channel.ts';
import {
	deliverMessage,
	getUndeliverableReason,
} from '#lib/server/inngest/functions/message-delivery.ts';
import { createConfessionThread } from '#lib/server/inngest/functions/thread-creation.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

import { logConfession } from './log.ts';
import {
	createConfessionSubmission,
	discardConfession,
	loadConfessionSubmissionChannel,
	upsertDurableAttachmentData,
} from './query.ts';
import { ConfessionSubmitEvent } from './schema.ts';
import {
	assertConfessionSubmissionChannel,
	createPublicConfession,
	describeDiscardedSubmission,
	findSubmissionRefusal,
	moveToThread,
	planSubmissionThread,
	resolveApprovedAt,
	resolveSubmissionDestination,
	type SerializedConfessionForProcess,
	serializeCreatedConfession,
	serializeDurableAttachment,
	serializeRequestedAttachment,
} from './state.ts';

const SERVICE_NAME = 'inngest.process-confession-submission';
const logger = Logger.byName(SERVICE_NAME);
const tracer = Tracer.byName(SERVICE_NAME);

const DELIVERING = {
	logger,
	activity: 'processing confession submission',
	eventName: 'spectro.inngest.confession_submission.discord_message.exception',
};

export const processConfessionSubmission = inngest.createFunction(
	{
		id: 'discord/interaction.process-confession-submission',
		name: 'Process Confession Submission',
		triggers: ConfessionSubmitEvent,
	},
	async ({ event, step }) => {
		await tracer.asyncSpan('process-confession-submission-function', async span => {
			const { id: eventId, data } = event;
			const { applicationId, interactionId, interactionToken } = data;

			span.setAttributes({
				'spectro.inngest.event.id': eventId,
				'spectro.inngest.event.name': event.name,
				'spectro.inngest.event.timestamp': event.ts,
				'spectro.inngest.event.data.application_id': applicationId,
				'spectro.inngest.event.data.interaction_id': interactionId,
				'spectro.channel.id': data.channelId,
				'spectro.author.id': data.authorId,
			});

			const preparationError = await step.run(
				{ id: 'prepare-submission', name: 'Prepare Submission' },
				async () => {
					const row = await loadConfessionSubmissionChannel(db, BigInt(data.channelId));
					return findSubmissionRefusal(data, new Date(event.ts), row);
				},
			);

			if (preparationError !== null) {
				await step.run(
					{
						id: 'edit-original-interaction-response-after-prepare',
						name: 'Edit Original Interaction Response',
					},
					async () => {
						await editInteractionResponse(DiscordClient, data, preparationError);
					},
				);
				return;
			}

			const createdConfession = await step.run(
				{ id: 'create-confession', name: 'Create Confession' },
				async () => {
					const createdAt = new Date(event.ts);
					const channel = assertConfessionSubmissionChannel(
						data.channelId,
						createdAt,
						await loadConfessionSubmissionChannel(db, BigInt(data.channelId)),
					);

					const destination = resolveSubmissionDestination(data);
					const created = await db.transaction(
						async tx =>
							await createConfessionSubmission(tx, {
								createdAt,
								guildId: channel.guildId,
								channelId: BigInt(data.channelId),
								authorId: BigInt(data.authorId),
								content: data.content,
								approvedAt: resolveApprovedAt(
									channel.isApprovalRequired,
									createdAt,
								),
								attachment: serializeRequestedAttachment(data.attachment),
								...destination,
							}),
						{ isolationLevel: 'read committed' },
					);

					return serializeCreatedConfession(data, {
						createdAt,
						channel,
						...destination,
						...created,
					});
				},
			);

			let preparedConfession = createdConfession;
			const plannedThread = planSubmissionThread(createdConfession);
			if (plannedThread !== null) {
				const threadResult = await step.run(
					{ id: 'create-discord-thread', name: 'Create Discord Thread' },
					async () =>
						await createConfessionThread(
							{
								discord: DiscordClient.ENV,
								logger,
								eventName:
									'spectro.inngest.confession_submission.thread_creation_failure_recovered.exception',
							},
							plannedThread,
						),
				);

				if (!threadResult.ok) {
					await step.run(
						{ id: 'discard-confession-after-thread', name: 'Discard Confession' },
						async () => {
							await discardUnloggedConfession(db, createdConfession);
						},
					);
					await step.run(
						{
							id: 'edit-original-interaction-response-after-thread',
							name: 'Edit Original Interaction Response',
						},
						async () => {
							await editInteractionResponse(
								DiscordClient,
								data,
								describeDiscardedSubmission(threadResult.reason),
							);
						},
					);
					return;
				}

				const { threadId } = threadResult;
				await step.run(
					{ id: 'save-discord-thread', name: 'Save Discord Thread' },
					async () => {
						await saveDiscordThread(
							db,
							BigInt(createdConfession.internalId),
							BigInt(threadId),
						);
					},
				);

				preparedConfession = moveToThread(createdConfession, plannedThread.title, threadId);
			}

			const logResult = await step.run(
				{ id: 'log-confession', name: 'Log Confession' },
				async () =>
					await logConfession(DiscordClient.ENV, preparedConfession, `${eventId}:log`),
			);

			if (!logResult.logged) {
				await step.run(
					{ id: 'discard-confession-after-log', name: 'Discard Confession' },
					async () => {
						await discardUnloggedConfession(db, createdConfession);
					},
				);
				if (logResult.resetLogChannelId !== null) {
					const { resetLogChannelId } = logResult;
					await step.run(
						{ id: 'reset-log-channel-after-log-failure', name: 'Reset Log Channel' },
						async () => {
							await resetLogChannel(db, BigInt(resetLogChannelId));
							logger.warn(
								'Log channel reset',
								'spectro.inngest.confession_submission.log_channel_reset',
							);
						},
					);
				}
				await step.run(
					{
						id: 'edit-original-interaction-response-after-log',
						name: 'Edit Original Interaction Response',
					},
					async () => {
						await editInteractionResponse(
							DiscordClient,
							data,
							describeDiscardedSubmission(logResult.reason),
						);
					},
				);
				return;
			}

			const { durableAttachment } = logResult;
			if (durableAttachment !== null) {
				await step.run(
					{
						id: 'persist-durable-attachment',
						name: 'Persist Durable Attachment',
					},
					async () => {
						await upsertDurableAttachmentData(
							db,
							BigInt(logResult.attachmentId),
							durableAttachment,
						);
					},
				);
			}

			if (preparedConfession.approvedAt === null) {
				await step.run(
					{
						id: 'edit-original-interaction-response-after-pending-log',
						name: 'Edit Original Interaction Response',
					},
					async () => {
						await editInteractionResponse(
							DiscordClient,
							data,
							`${preparedConfession.channel.label} #${preparedConfession.confessionId} has been submitted and is pending moderator approval.`,
						);
					},
				);
				return;
			}

			const postResult = await step.run(
				{ id: 'post-confession', name: 'Post Confession' },
				async () => {
					const publicConfession = createPublicConfession(
						preparedConfession,
						durableAttachment === null
							? null
							: serializeDurableAttachment(durableAttachment),
					);

					const delivery = await deliverMessage(
						DELIVERING,
						async () =>
							await DiscordClient.ENV.createMessage(
								publicConfession.publishChannelId,
								createConfessionPayload(publicConfession),
								`${eventId}:post`,
							),
					);
					if (delivery.delivered) return null;

					const { code, error } = delivery;
					logger.warn(
						`Recovered Discord publish failure code ${code}.`,
						'spectro.inngest.confession_submission.publish_failure_recovered.exception',
						{ attributes: { 'spectro.discord.error.code': code }, error },
					);
					return `${publicConfession.channel.label} #${publicConfession.confessionId} has been submitted, but ${getUndeliverableReason(code, 'confession channel')}.`;
				},
			);

			if (postResult !== null) {
				await step.run(
					{
						id: 'edit-original-interaction-response-after-post',
						name: 'Edit Original Interaction Response',
					},
					async () => {
						await editInteractionResponse(DiscordClient, data, postResult);
					},
				);
				return;
			}

			await step.run(
				{
					id: 'delete-original-interaction-response',
					name: 'Delete Original Interaction Response',
				},
				async () => {
					await DiscordClient.deleteOriginalInteractionResponse(
						applicationId,
						interactionToken,
					);
				},
			);
		});
	},
);

interface InteractionTarget {
	applicationId: string;
	interactionToken: string;
}

async function editInteractionResponse(
	discord: Pick<typeof DiscordClient, 'editOriginalInteractionResponse'>,
	{ applicationId, interactionToken }: InteractionTarget,
	content: string,
) {
	await respondToInteraction(
		{
			logger,
			operation: 'original interaction response edit',
			eventName: 'spectro.inngest.confession_submission.interaction_response.exception',
		},
		async () =>
			await discord.editOriginalInteractionResponse(applicationId, interactionToken, {
				content,
				allowed_mentions: { parse: [] },
			}),
	);
}

async function discardUnloggedConfession(
	db: Database,
	{ internalId, confessionId, channel: { guildId } }: SerializedConfessionForProcess,
) {
	await db.transaction(
		async tx => {
			await discardConfession(tx, {
				guildId: BigInt(guildId),
				internalId: BigInt(internalId),
				confessionId: BigInt(confessionId),
			});
		},
		{ isolationLevel: 'read committed' },
	);
	logger.warn(
		'Confession discarded before it reached the moderators',
		'spectro.inngest.confession_submission.discarded',
		{ attributes: { 'spectro.confession.internal.id': internalId } },
	);
}
