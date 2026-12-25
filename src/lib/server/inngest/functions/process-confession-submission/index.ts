import { NonRetriableError } from 'inngest';

import { DiscordClient } from '#lib/server/api/discord.ts';
import { db } from '#lib/server/database/index.ts';
import { inngest } from '#lib/server/inngest/client/index.ts';
import { resolveApprovedChannelThread } from '#lib/server/inngest/functions/approved-thread.ts';
import {
	createConfessionPayload,
	createLogPayload,
	type LogPayloadMode,
} from '#lib/server/inngest/functions/confession-payload.ts';
import { respondToInteraction } from '#lib/server/inngest/functions/interaction-response.ts';
import { resetLogChannel } from '#lib/server/inngest/functions/log-channel.ts';
import {
	deliverMessage,
	describeLogFailure,
	getUndeliverableMessage,
	type UndeliverableMessage,
} from '#lib/server/inngest/functions/message-delivery.ts';
import { createConfessionThread } from '#lib/server/inngest/functions/thread-creation.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';
import { parseDiscordAttachmentCdnUrl } from '#lib/url/discord.ts';

import { downloadDiscordAttachment } from './attachment/download.ts';
import { extractDurableAttachmentMetadata } from './attachment/durable.ts';
import {
	createConfessionSubmission,
	loadApprovedThreadTitle,
	loadConfessionSubmissionChannel,
	upsertDurableAttachmentData,
} from './query.ts';
import { ConfessionSubmitEvent } from './schema.ts';
import {
	assertConfessionSubmissionChannel,
	createPublicConfession,
	type FailedLogConfessionResult,
	InvalidUploadedAttachmentStateError,
	type LogConfessionResult,
	mapConfessionSubmissionChannel,
	type SerializedConfessionForProcess,
	serializeDurableAttachment,
	serializeRequestedAttachment,
} from './state.ts';

const SERVICE_NAME = 'inngest.process-confession-submission';
const logger = Logger.byName(SERVICE_NAME);
const tracer = Tracer.byName(SERVICE_NAME);

const DISCORD_ATTACHMENT_MAX_BYTES = 8 * 1024 * 1024;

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
					const submittedAt = new Date(event.ts);
					const channel = mapConfessionSubmissionChannel(
						await loadConfessionSubmissionChannel(db, BigInt(data.channelId)),
						submittedAt,
					);
					if (typeof channel === 'string') return channel;

					return data.mode === 'message' &&
						data.threadId !== null &&
						data.threadTitle === null
						? 'Spectro cannot submit confessions in this thread without a thread name.'
						: null;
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
				async (): Promise<SerializedConfessionForProcess> => {
					const createdAt = new Date(event.ts);
					const channel = assertConfessionSubmissionChannel(
						await loadConfessionSubmissionChannel(db, BigInt(data.channelId)),
						createdAt,
						data.channelId,
					);

					let parentMessageId: string | null = null;
					let threadId: string | null = null;
					switch (data.mode) {
						case 'message':
							({ parentMessageId, threadId } = data);
							break;
						case 'new-thread':
							break;
						case 'new-thread-reply':
							({ parentMessageId } = data);
							break;
					}

					let newThreadTitle: string | null = null;
					switch (data.mode) {
						case 'new-thread':
						case 'new-thread-reply':
							newThreadTitle = data.threadTitle;
							break;
						case 'message':
							break;
					}

					let existingThreadId: bigint | null = null;
					let existingThreadTitle: string | null = null;
					if (threadId !== null) {
						existingThreadId = BigInt(threadId);
						existingThreadTitle = data.threadTitle;
					}

					const { internalId, confessionId, pendingThread } = await db.transaction(
						async tx =>
							await createConfessionSubmission(tx, {
								createdAt,
								guildId: channel.guildId,
								channelId: BigInt(data.channelId),
								authorId: BigInt(data.authorId),
								content: data.content,
								isApprovalRequired: channel.isApprovalRequired,
								parentMessageId:
									parentMessageId === null ? null : BigInt(parentMessageId),
								attachment: serializeRequestedAttachment(data.attachment),
								newThreadTitle,
								existingThreadId,
								existingThreadTitle,
							}),
						{ isolationLevel: 'read committed' },
					);

					let publishChannelId = data.channelId;
					let pendingChannelThreadId: string | null = null;
					let pendingThreadTitle: string | null = null;
					let thread: SerializedConfessionForProcess['thread'] = null;
					if (pendingThread !== null) {
						pendingChannelThreadId = pendingThread.id.toString();
						pendingThreadTitle = pendingThread.title;
						const { approved } = pendingThread;
						if (approved !== null) {
							publishChannelId = approved.threadId.toString();
							thread = {
								id: approved.threadId.toString(),
								title: pendingThread.title,
							};
						}
					}

					return {
						internalId: internalId.toString(),
						confessionId: confessionId.toString(),
						channelId: data.channelId,
						pendingChannelThreadId,
						publishChannelId,
						authorId: data.authorId,
						content: data.content,
						createdAt: createdAt.toISOString(),
						approvedAt: channel.isApprovalRequired ? null : createdAt.toISOString(),
						parentMessageId,
						pendingThreadTitle,
						channel: {
							guildId: channel.guildId.toString(),
							label: channel.label,
							color: channel.color,
							logChannelId: channel.logChannelId.toString(),
							isApprovalRequired: channel.isApprovalRequired,
						},
						thread,
						attachment:
							data.attachment === null
								? null
								: {
										id: data.attachment.id,
										filename: data.attachment.filename,
										contentType: data.attachment.contentType,
										url: data.attachment.url,
										proxyUrl: data.attachment.proxyUrl,
									},
					};
				},
			);

			let preparedConfession = createdConfession;
			const { pendingChannelThreadId } = createdConfession;
			if (
				pendingChannelThreadId !== null &&
				createdConfession.thread === null &&
				createdConfession.approvedAt !== null
			) {
				const threadResult = await step.run(
					{ id: 'create-discord-thread', name: 'Create Discord Thread' },
					async () => {
						// Existing threads are already approved, so only new threads reach this step.
						if (data.mode === 'message') {
							throw new NonRetriableError('message submission cannot create thread');
						}
						return await createConfessionThread(
							{
								discord: DiscordClient.ENV,
								logger,
								eventName:
									'spectro.inngest.confession_submission.thread_creation_failure_recovered.exception',
							},
							{
								label: createdConfession.channel.label,
								confessionId: createdConfession.confessionId,
								channelId: data.channelId,
								parentMessageId: createdConfession.parentMessageId,
								title: data.threadTitle,
							},
						);
					},
				);

				if (!threadResult.ok) {
					await step.run(
						{
							id: 'edit-original-interaction-response-after-thread',
							name: 'Edit Original Interaction Response',
						},
						async () => {
							await editInteractionResponse(
								DiscordClient,
								data,
								threadResult.content,
							);
						},
					);
					return;
				}

				const threadId = await step.run(
					{ id: 'resolve-approved-thread', name: 'Resolve Approved Thread' },
					async () => {
						const { threadId } = await db.transaction(
							async tx =>
								await resolveApprovedChannelThread(tx, {
									threadId: BigInt(threadResult.threadId),
									confessionInternalId: BigInt(createdConfession.internalId),
								}),
							{ isolationLevel: 'read committed' },
						);
						return threadId.toString();
					},
				);

				const title = await step.run(
					{ id: 'load-approved-thread-title', name: 'Load Approved Thread Title' },
					async () =>
						await loadApprovedThreadTitle(db, BigInt(data.channelId), BigInt(threadId)),
				);

				preparedConfession = {
					...createdConfession,
					publishChannelId: threadId,
					pendingThreadTitle: title,
					thread: {
						id: threadId,
						title,
					},
				};
			}

			const logResult = await step.run(
				{ id: 'log-confession', name: 'Log Confession' },
				async () =>
					await logConfession(DiscordClient.ENV, preparedConfession, `${eventId}:log`),
			);

			if (!logResult.logged) {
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
						await editInteractionResponse(DiscordClient, data, logResult.content);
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
					return getUndeliverableMessage(code, {
						label: publicConfession.channel.label,
						confessionId: publicConfession.confessionId,
						channel: 'confession channel',
						status: 'submitted',
					});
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
			}),
	);
}

/** Logs a confession for the moderators. The log message also stores the durable copy of the attachment. */
async function logConfession(
	discord: Pick<DiscordClient, 'createMessage'>,
	confession: SerializedConfessionForProcess,
	idempotencySeed: string,
): Promise<LogConfessionResult> {
	const { attachment, channel, internalId } = confession;
	const mode: LogPayloadMode = channel.isApprovalRequired
		? { type: 'pending', internalId: BigInt(internalId) }
		: { type: 'published' };

	if (attachment === null) {
		const delivery = await deliverMessage(
			DELIVERING,
			async () =>
				await discord.createMessage(
					channel.logChannelId,
					createLogPayload(confession, mode),
					idempotencySeed,
				),
		);
		return delivery.delivered
			? { logged: true, attachmentId: null, durableAttachment: null }
			: recoverLogFailure(confession, delivery);
	}

	const { url, id, filename, contentType } = attachment;
	if (parseDiscordAttachmentCdnUrl(url) === null) {
		InvalidUploadedAttachmentStateError.throwNew(id);
	}

	const data = await downloadDiscordAttachment(await fetch(url), DISCORD_ATTACHMENT_MAX_BYTES);
	const delivery = await deliverMessage(
		DELIVERING,
		async () =>
			await discord.createMessage(
				channel.logChannelId,
				createLogPayload(confession, mode, `attachment://${filename}`),
				idempotencySeed,
				[{ contentType, data, filename }],
			),
	);
	if (!delivery.delivered) return recoverLogFailure(confession, delivery);

	const durableAttachment = extractDurableAttachmentMetadata(delivery.message);
	if (durableAttachment !== null) return { logged: true, attachmentId: id, durableAttachment };

	const error = new NonRetriableError('durable attachment not found');
	logger.error(
		'Durable attachment was not found after log upload',
		'spectro.inngest.confession_submission.durable_attachment_missing',
		{
			attributes: {
				'spectro.confession.internal.id': internalId,
				'spectro.attachment.id': id,
			},
		},
	);
	throw error;
}

function recoverLogFailure(
	{ channel, channelId, confessionId }: SerializedConfessionForProcess,
	{ code, error }: UndeliverableMessage,
): FailedLogConfessionResult {
	const failure = describeLogFailure(code, {
		label: channel.label,
		confessionId,
		channelId,
		status: channel.isApprovalRequired
			? 'submitted, but its publication is pending approval'
			: 'published',
	});
	const details = { attributes: { 'spectro.discord.error.code': code }, error };
	if (failure.resetLogChannelId === null) {
		logger.warn(
			`Recovered Discord log-message failure code ${code}.`,
			'spectro.inngest.confession_submission.log_message_failure_recovered.exception',
			details,
		);
	} else {
		logger.warn(
			`Recovered Discord log-channel failure code ${code}.`,
			'spectro.inngest.confession_submission.log_channel_failure_recovered.exception',
			details,
		);
	}

	return { logged: false, ...failure };
}
