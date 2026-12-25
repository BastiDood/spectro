import { strictEqual } from 'node:assert/strict';

import { eq } from 'drizzle-orm';
import { NonRetriableError } from 'inngest';

import { DiscordClient } from '#lib/server/api/discord.ts';
import { db } from '#lib/server/database/index.ts';
import * as schema from '#lib/server/database/models/index.ts';
import { inngest } from '#lib/server/inngest/client/index.ts';
import { resolveApprovedChannelThread } from '#lib/server/inngest/functions/approved-thread.ts';
import {
	createConfessionPayload,
	createLogPayload,
	getConfessionErrorMessage,
	getThreadCreationErrorMessage,
} from '#lib/server/inngest/functions/confession-payload.ts';
import {
	ERROR_INVALID_FORM_BODY,
	ERROR_INVALID_WEBHOOK_TOKEN,
	ERROR_MAX_ACTIVE_THREADS_REACHED,
	ERROR_MISSING_ACCESS,
	ERROR_MISSING_PERMISSIONS,
	ERROR_THREAD_ALREADY_CREATED_FOR_MESSAGE,
	ERROR_THREAD_LOCKED,
	ERROR_UNKNOWN_CHANNEL,
	ERROR_UNKNOWN_WEBHOOK,
	DiscordError,
	parseDiscordErrorCode,
} from '#lib/server/models/discord/errors.ts';
import { EPHEMERAL } from '#lib/server/models/discord/message/flags.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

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

interface CreatedThreadResult {
	ok: true;
	threadId: string;
}

interface FailedThreadCreationResult {
	ok: false;
	content: string;
}

type ThreadCreationResult = CreatedThreadResult | FailedThreadCreationResult;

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
			span.setAttributes({
				'spectro.inngest.event.id': event.id,
				'spectro.inngest.event.name': event.name,
				'spectro.inngest.event.timestamp': event.ts,
				'spectro.inngest.event.data.internal_id': event.data.internalId,
				'spectro.inngest.event.data.application_id': event.data.applicationId,
				'spectro.inngest.event.data.interaction_id': event.data.interactionId,
				'spectro.confession.verdict': event.data.verdict,
			});

			const verdictResult = await step.run(
				{ id: 'submit-verdict', name: 'Submit Confession Verdict' },
				async () =>
					await submitConfessionVerdict(
						new Date(event.ts),
						BigInt(event.data.internalId),
						event.data.moderatorId,
						event.data.verdict,
					),
			);

			if (typeof verdictResult === 'string') {
				await step.run(
					{
						id: 'send-verdict-failure-follow-up',
						name: 'Send Verdict Failure Follow-up',
					},
					async () => {
						try {
							await DiscordClient.createFollowupMessage(
								event.data.applicationId,
								event.data.interactionToken,
								{
									content: verdictResult,
									flags: EPHEMERAL,
								},
							);
						} catch (error) {
							if (error instanceof DiscordError) {
								switch (parseDiscordErrorCode(error.code)) {
									case ERROR_UNKNOWN_WEBHOOK:
									case ERROR_INVALID_WEBHOOK_TOKEN: {
										const wrapped = new NonRetriableError(
											'discord rejected verdict failure follow-up',
											{ cause: error },
										);
										logger.error(
											'Discord rejected verdict failure follow-up',
											'spectro.inngest.confession_verdict.failure_followup.exception',
											{
												attributes: {
													'spectro.discord.error.code': error.code,
												},
												error: wrapped,
											},
										);
										throw wrapped;
									}
									case ERROR_INVALID_FORM_BODY:
									case ERROR_MAX_ACTIVE_THREADS_REACHED:
									case ERROR_MISSING_ACCESS:
									case ERROR_MISSING_PERMISSIONS:
									case ERROR_THREAD_ALREADY_CREATED_FOR_MESSAGE:
									case ERROR_THREAD_LOCKED:
									case ERROR_UNKNOWN_CHANNEL:
									case null:
										break;
								}
							}
							throw error;
						}
					},
				);
				return;
			}

			if (verdictResult !== null) {
				await step.run(
					{ id: 'edit-rejected-log-message', name: 'Edit Rejected Log Message' },
					async () => {
						try {
							await DiscordClient.editOriginalInteractionResponse(
								event.data.applicationId,
								event.data.interactionToken,
								createLogPayload(
									verdictResult,
									{
										type: 'verdict-deleted',
										moderatorId: BigInt(event.data.moderatorId),
										timestamp: new Date(event.ts),
									},
									verdictResult.attachment?.url,
								),
							);
						} catch (error) {
							if (error instanceof DiscordError) {
								switch (parseDiscordErrorCode(error.code)) {
									case ERROR_UNKNOWN_WEBHOOK:
									case ERROR_INVALID_WEBHOOK_TOKEN: {
										const wrapped = new NonRetriableError(
											'discord rejected rejection log message edit',
											{ cause: error },
										);
										logger.error(
											'Discord rejected rejection log message edit',
											'spectro.inngest.confession_verdict.log_message.exception',
											{
												attributes: {
													'spectro.discord.error.code': error.code,
												},
												error: wrapped,
											},
										);
										throw wrapped;
									}
									case ERROR_INVALID_FORM_BODY:
									case ERROR_MAX_ACTIVE_THREADS_REACHED:
									case ERROR_MISSING_ACCESS:
									case ERROR_MISSING_PERMISSIONS:
									case ERROR_THREAD_ALREADY_CREATED_FOR_MESSAGE:
									case ERROR_THREAD_LOCKED:
									case ERROR_UNKNOWN_CHANNEL:
									case null:
										break;
								}
							}
							throw error;
						}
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
						async (): Promise<ThreadCreationResult> => {
							try {
								if (pendingThread.parentMessageId === null) {
									const { id } = await DiscordClient.ENV.createPublicThread(
										loaded.channelId,
										pendingThread.title,
									);
									return { ok: true, threadId: id };
								}

								const { id } =
									await DiscordClient.ENV.createPublicThreadFromMessage({
										channelId: loaded.channelId,
										messageId: pendingThread.parentMessageId,
										name: pendingThread.title,
									});
								return { ok: true, threadId: id };
							} catch (error) {
								if (error instanceof DiscordError) {
									const code = parseDiscordErrorCode(error.code);
									switch (code) {
										case ERROR_THREAD_ALREADY_CREATED_FOR_MESSAGE:
											logger.warn(
												`Recovered Discord thread creation failure code ${error.code}.`,
												'spectro.inngest.confession_verdict.thread_creation_failure_recovered.exception',
												{
													attributes: {
														'spectro.discord.error.code': error.code,
													},
													error,
												},
											);
											return pendingThread.parentMessageId === null
												? {
														ok: false,
														content: getThreadCreationErrorMessage(
															code,
															{
																label: loaded.channel.label,
																confessionId: loaded.confessionId,
															},
														),
													}
												: {
														ok: true,
														threadId: pendingThread.parentMessageId,
													};
										case ERROR_UNKNOWN_CHANNEL:
										case ERROR_MISSING_ACCESS:
										case ERROR_MISSING_PERMISSIONS:
										case ERROR_THREAD_LOCKED:
										case ERROR_MAX_ACTIVE_THREADS_REACHED:
											logger.warn(
												`Recovered Discord thread creation failure code ${error.code}.`,
												'spectro.inngest.confession_verdict.thread_creation_failure_recovered.exception',
												{
													attributes: {
														'spectro.discord.error.code': error.code,
													},
													error,
												},
											);
											return {
												ok: false,
												content: getThreadCreationErrorMessage(code, {
													label: loaded.channel.label,
													confessionId: loaded.confessionId,
												}),
											};
										case ERROR_INVALID_FORM_BODY:
										case ERROR_INVALID_WEBHOOK_TOKEN:
										case ERROR_UNKNOWN_WEBHOOK:
										case null:
											break;
									}
								}
								throw error;
							}
						},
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
						try {
							const { id, channel_id, timestamp } =
								await DiscordClient.ENV.createMessage(
									confession.publishChannelId,
									createConfessionPayload(confession),
									`${event.id}:approval`,
								);
							span.setAttributes({
								'spectro.discord.message.id': id,
								'spectro.discord.channel.id': channel_id,
								'spectro.discord.message.timestamp': timestamp,
							});

							return null;
						} catch (error) {
							if (error instanceof DiscordError) {
								const code = parseDiscordErrorCode(error.code);
								switch (code) {
									case ERROR_INVALID_FORM_BODY: {
										const wrapped = new NonRetriableError(
											'discord rejected createMessage nonce payload',
											{ cause: error },
										);
										logger.error(
											'Discord nonce validation failed while processing confession verdict',
											'spectro.inngest.confession_verdict.discord_message.exception',
											{
												attributes: {
													'spectro.discord.error.code': error.code,
												},
												error: wrapped,
											},
										);
										throw wrapped;
									}
									case ERROR_UNKNOWN_CHANNEL:
									case ERROR_MISSING_ACCESS:
									case ERROR_MISSING_PERMISSIONS:
										logger.warn(
											`Recovered Discord publish failure code ${error.code}.`,
											'spectro.inngest.confession_verdict.discord_message_failure_recovered.exception',
											{
												attributes: {
													'spectro.discord.error.code': error.code,
												},
												error,
											},
										);
										return getConfessionErrorMessage(code, {
											label: confession.channel.label,
											confessionId: confession.confessionId,
											channel: 'confession channel',
											status: 'approved internally',
										});
									case ERROR_INVALID_WEBHOOK_TOKEN:
									case ERROR_MAX_ACTIVE_THREADS_REACHED:
									case ERROR_THREAD_ALREADY_CREATED_FOR_MESSAGE:
									case ERROR_THREAD_LOCKED:
									case ERROR_UNKNOWN_WEBHOOK:
									case null:
										break;
								}
							}
							throw error;
						}
					}),
			);

			if (result === null) {
				await step.run(
					{
						id: 'edit-approval-log-after-dispatch',
						name: 'Edit Approval Log After Dispatch',
					},
					async () => {
						try {
							await DiscordClient.editOriginalInteractionResponse(
								event.data.applicationId,
								event.data.interactionToken,
								createLogPayload(
									confession,
									{
										type: 'verdict-approved',
										moderatorId: BigInt(event.data.moderatorId),
										timestamp: new Date(event.ts),
									},
									confession.attachment?.url,
								),
							);
						} catch (error) {
							if (error instanceof DiscordError) {
								switch (parseDiscordErrorCode(error.code)) {
									case ERROR_UNKNOWN_WEBHOOK:
									case ERROR_INVALID_WEBHOOK_TOKEN: {
										const wrapped = new NonRetriableError(
											'discord rejected approval log message edit',
											{ cause: error },
										);
										logger.error(
											'Discord rejected approval log message edit',
											'spectro.inngest.confession_verdict.log_message.exception',
											{
												attributes: {
													'spectro.discord.error.code': error.code,
												},
												error: wrapped,
											},
										);
										throw wrapped;
									}
									case ERROR_INVALID_FORM_BODY:
									case ERROR_MAX_ACTIVE_THREADS_REACHED:
									case ERROR_MISSING_ACCESS:
									case ERROR_MISSING_PERMISSIONS:
									case ERROR_THREAD_ALREADY_CREATED_FOR_MESSAGE:
									case ERROR_THREAD_LOCKED:
									case ERROR_UNKNOWN_CHANNEL:
									case null:
										break;
								}
							}
							throw error;
						}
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
					try {
						await DiscordClient.editOriginalInteractionResponse(
							event.data.applicationId,
							event.data.interactionToken,
							createLogPayload(
								confession,
								{
									type: 'verdict-approved',
									moderatorId: BigInt(event.data.moderatorId),
									timestamp: new Date(event.ts),
								},
								confession.attachment?.url,
							),
						);
					} catch (error) {
						if (error instanceof DiscordError) {
							switch (parseDiscordErrorCode(error.code)) {
								case ERROR_UNKNOWN_WEBHOOK:
								case ERROR_INVALID_WEBHOOK_TOKEN: {
									const wrapped = new NonRetriableError(
										'discord rejected failed approval log message edit',
										{ cause: error },
									);
									logger.error(
										'Discord rejected failed approval log message edit',
										'spectro.inngest.confession_verdict.log_message.exception',
										{
											attributes: {
												'spectro.discord.error.code': error.code,
											},
											error: wrapped,
										},
									);
									throw wrapped;
								}
								case ERROR_INVALID_FORM_BODY:
								case ERROR_MAX_ACTIVE_THREADS_REACHED:
								case ERROR_MISSING_ACCESS:
								case ERROR_MISSING_PERMISSIONS:
								case ERROR_THREAD_ALREADY_CREATED_FOR_MESSAGE:
								case ERROR_THREAD_LOCKED:
								case ERROR_UNKNOWN_CHANNEL:
								case null:
									break;
							}
						}
						throw error;
					}
				},
			);

			await step.run(
				{ id: 'send-failure-follow-up', name: 'Send Failure Follow-up' },
				async () => {
					try {
						await DiscordClient.createFollowupMessage(
							event.data.applicationId,
							event.data.interactionToken,
							{
								content: result,
								flags: EPHEMERAL,
							},
						);
					} catch (error) {
						if (error instanceof DiscordError) {
							switch (parseDiscordErrorCode(error.code)) {
								case ERROR_UNKNOWN_WEBHOOK:
								case ERROR_INVALID_WEBHOOK_TOKEN: {
									const wrapped = new NonRetriableError(
										'discord rejected approval failure follow-up',
										{ cause: error },
									);
									logger.error(
										'Discord rejected approval failure follow-up',
										'spectro.inngest.confession_verdict.failure_followup.exception',
										{
											attributes: {
												'spectro.discord.error.code': error.code,
											},
											error: wrapped,
										},
									);
									throw wrapped;
								}
								case ERROR_INVALID_FORM_BODY:
								case ERROR_MAX_ACTIVE_THREADS_REACHED:
								case ERROR_MISSING_ACCESS:
								case ERROR_MISSING_PERMISSIONS:
								case ERROR_THREAD_ALREADY_CREATED_FOR_MESSAGE:
								case ERROR_THREAD_LOCKED:
								case ERROR_UNKNOWN_CHANNEL:
								case null:
									break;
							}
						}
						throw error;
					}
				},
			);
		});
	},
);

async function submitConfessionVerdict(
	timestamp: Date,
	internalId: bigint,
	moderatorId: string,
	verdict: ConfessionVerdict,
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
					if (confession.missingAttachmentId !== null) {
						if (verdict === 'approve') MissingDurableAttachmentApprovalError.throwNew();

						logger.warn(
							'Durable attachment is missing for rejected confession',
							'spectro.inngest.confession_verdict.durable_attachment_missing',
							{
								attributes: {
									'spectro.attachment.id':
										confession.missingAttachmentId.toString(),
								},
							},
						);
					}

					if (confession.disabledAt !== null && confession.disabledAt <= timestamp) {
						DisabledChannelConfessError.throwNew(confession.disabledAt);
					}

					if (confession.approvedAt !== null) {
						AlreadyApprovedApprovalError.throwNew(confession.approvedAt);
					}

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
