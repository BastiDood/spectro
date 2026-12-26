import { DiscordClient } from '#lib/server/api/discord/index.ts';
import { escapeMetadata } from '#lib/server/channel/label.ts';
import { createConfessionThread } from '#lib/server/confession/create-thread/index.ts';
import { getUndeliverableReason } from '#lib/server/confession/deliver/index.ts';
import { withDownloads } from '#lib/server/confession/download/index.ts';
import { publishConfession } from '#lib/server/confession/publish/index.ts';
import { resetLogChannel } from '#lib/server/confession/reset-log-channel/index.ts';
import { saveDiscordThread } from '#lib/server/confession/save-thread/index.ts';
import { forwardUploads, ReplayBuffer } from '#lib/server/confession/transfer.ts';
import { db } from '#lib/server/database/index.ts';
import type { Database } from '#lib/server/database/models/index.ts';
import { inngest } from '#lib/server/inngest/client/index.ts';
import { respondToInteraction } from '#lib/server/interactions/respond/index.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

import { ConfessionSubmitEvent } from './event.ts';
import { logConfession, nameUploads } from './log/index.ts';
import {
	createConfessionSubmission,
	discardConfession,
	loadConfessionSubmissionChannel,
	upsertDurableAttachmentData,
} from './query.ts';
import {
	mapConfessionSubmissionChannel,
	createPublicConfession,
	describeDiscardedSubmission,
	moveToThread,
	planSubmissionThread,
	resolveApprovedAt,
	resolveSubmissionDestination,
	type SerializedConfessionForProcess,
	serializeCreatedConfession,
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

			const createdConfession = await step.run(
				{ id: 'create-confession', name: 'Create Confession' },
				async () => {
					const createdAt = new Date(event.ts);
					const channelId = BigInt(data.channelId);
					const channel = mapConfessionSubmissionChannel(
						createdAt,
						await loadConfessionSubmissionChannel(db, channelId),
					);
					if (typeof channel === 'string') return channel;

					const destination = resolveSubmissionDestination(data);
					if (typeof destination === 'string') return destination;

					const created = await db.transaction(
						async tx =>
							await createConfessionSubmission(tx, {
								createdAt,
								guildId: channel.guildId,
								channelId,
								authorId: BigInt(data.authorId),
								content: data.content,
								approvedAt: resolveApprovedAt(
									channel.isApprovalRequired,
									createdAt,
								),
								attachments: data.attachments,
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

			if (typeof createdConfession === 'string') {
				await step.run(
					{
						id: 'edit-original-interaction-response-after-prepare',
						name: 'Edit Original Interaction Response',
					},
					async () => {
						await editInteractionResponse(DiscordClient, data, createdConfession);
					},
				);

				return;
			}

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
				{ id: 'deliver-confession', name: 'Deliver Confession' },
				async () => {
					const attachments = nameUploads(
						data.attachments,
						preparedConfession.confessionId,
					);
					const replay =
						preparedConfession.approvedAt === null ? null : new ReplayBuffer();

					const result = await withDownloads(
						fetch,
						attachments,
						async sources =>
							await logConfession(
								DiscordClient.ENV,
								{ ...preparedConfession, attachments },
								`${eventId}:log`,
								replay === null ? forwardUploads(sources) : replay.capture(sources),
							),
					);

					if (!result.logged) return result;
					if (result.uploads.length > 0) {
						await upsertDurableAttachmentData(db, result.uploads);
					}

					if (replay === null) {
						return { logged: true as const, postResult: null };
					}

					const publicConfession = createPublicConfession(
						preparedConfession,
						result.uploads.map(({ durableAttachment }) => durableAttachment),
					);

					const delivery = await publishConfession(
						DiscordClient.ENV,
						DELIVERING,
						publicConfession,
						`${eventId}:post`,
						replay.take(),
					);

					if (delivery.delivered) return { logged: true as const, postResult: null };

					const { code, error } = delivery;
					logger.warn(
						`Recovered Discord publish failure code ${code}.`,
						'spectro.inngest.confession_submission.publish_failure_recovered.exception',
						{ attributes: { 'spectro.discord.error.code': code }, error },
					);

					return {
						logged: true as const,
						postResult: `${escapeMetadata(publicConfession.channel.label)} #${publicConfession.confessionId} has been submitted, but ${getUndeliverableReason(code, 'confession channel')}.`,
					};
				},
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
							const reset = await resetLogChannel(db, {
								channelId: BigInt(resetLogChannelId),
								logChannelId: BigInt(createdConfession.channel.logChannelId),
							});
							if (reset) {
								logger.warn(
									'Log channel reset',
									'spectro.inngest.confession_submission.log_channel_reset',
								);
							}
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
							`${escapeMetadata(preparedConfession.channel.label)} #${preparedConfession.confessionId} has been submitted and is pending moderator approval.`,
						);
					},
				);

				return;
			}

			const { postResult } = logResult;
			if (typeof postResult === 'string') {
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
