import { NonRetriableError } from 'inngest';

import { hasAllFlags } from '#lib/bits.ts';
import { DiscordClient } from '#lib/server/api/discord.ts';
import { db } from '#lib/server/database/index.ts';
import { inngest } from '#lib/server/inngest/client/index.ts';
import {
	createConfessionPayload,
	createLogPayload,
	getConfessionErrorMessage,
} from '#lib/server/inngest/functions/confession-payload.ts';
import { resetLogChannel } from '#lib/server/inngest/functions/log-channel.ts';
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
import { ATTACH_FILES } from '#lib/server/models/discord/permission.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

import { loadResendConfession } from './query.ts';
import { ConfessionResendEvent } from './schema.ts';
import { createResendConfessionState } from './state.ts';

const SERVICE_NAME = 'inngest.process-confession-resend';
const logger = Logger.byName(SERVICE_NAME);
const tracer = Tracer.byName(SERVICE_NAME);

interface LogFailure {
	content: string;
	resetLogChannelId: string | null;
}

export const processConfessionResend = inngest.createFunction(
	{
		id: 'discord/interaction.process-confession-resend',
		name: 'Process Confession Resend',
		triggers: ConfessionResendEvent,
	},
	async ({ event, step }) => {
		await tracer.asyncSpan('process-confession-resend-function', async span => {
			const { id: eventId, data } = event;
			const { applicationId, interactionId, interactionToken } = data;

			span.setAttributes({
				'spectro.inngest.event.id': eventId,
				'spectro.inngest.event.name': event.name,
				'spectro.inngest.event.timestamp': event.ts,
				'spectro.inngest.event.data.application_id': applicationId,
				'spectro.inngest.event.data.interaction_id': interactionId,
				'spectro.channel.id': data.channelId,
				'spectro.moderator.id': data.moderatorId,
				'spectro.confession.id': data.confessionId,
			});

			const confessionId = BigInt(data.confessionId);
			const confession = await step.run(
				{ id: 'load-resend-confession', name: 'Load Resend Confession' },
				async () => {
					const loaded = await loadResendConfession(
						db,
						BigInt(data.channelId),
						confessionId,
					);
					return createResendConfessionState(
						loaded,
						confessionId,
						hasAllFlags(BigInt(data.memberPermissions), ATTACH_FILES),
					);
				},
			);

			if (typeof confession === 'string') {
				await step.run(
					{
						id: 'edit-original-interaction-response-after-prepare',
						name: 'Edit Original Interaction Response',
					},
					async () => {
						try {
							await DiscordClient.editOriginalInteractionResponse(
								applicationId,
								interactionToken,
								{
									content: confession,
								},
							);
						} catch (error) {
							if (error instanceof DiscordError) {
								switch (parseDiscordErrorCode(error.code)) {
									case ERROR_UNKNOWN_WEBHOOK:
									case ERROR_INVALID_WEBHOOK_TOKEN: {
										const wrapped = new NonRetriableError(
											'discord rejected original interaction response edit',
											{ cause: error },
										);
										logger.error(
											'Discord rejected original interaction response edit',
											'spectro.inngest.confession_resend.interaction_response.exception',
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

			const logResult = await step.run(
				{ id: 'log-resent-confession', name: 'Log Resent Confession' },
				async (): Promise<LogFailure | null> => {
					try {
						await DiscordClient.ENV.createMessage(
							confession.channel.logChannelId,
							createLogPayload(confession, {
								type: 'resent',
								moderatorId: BigInt(data.moderatorId),
								timestamp: new Date(),
							}),
							`${eventId}:log`,
						);
					} catch (error) {
						if (error instanceof DiscordError) {
							const code = parseDiscordErrorCode(error.code);
							switch (code) {
								case ERROR_INVALID_FORM_BODY: {
									const wrapped = new NonRetriableError(
										'discord rejected createMessage nonce payload',
										{
											cause: error,
										},
									);
									logger.error(
										'Discord nonce validation failed while resending confession',
										'spectro.inngest.confession_resend.discord_message.exception',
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
									logger.warn(
										`Recovered Discord log-channel failure code ${error.code}.`,
										'spectro.inngest.confession_resend.log_channel_failure_recovered.exception',
										{
											attributes: {
												'spectro.discord.error.code': error.code,
											},
											error,
										},
									);
									return {
										content: getConfessionErrorMessage(code, {
											label: confession.channel.label,
											confessionId: confession.confessionId,
											channel: 'log channel',
											status: 'resent',
										}),
										resetLogChannelId: confession.channelId,
									};
								case ERROR_MISSING_ACCESS:
								case ERROR_MISSING_PERMISSIONS:
									logger.warn(
										`Recovered Discord log-message failure code ${error.code}.`,
										'spectro.inngest.confession_resend.log_message_failure_recovered.exception',
										{
											attributes: {
												'spectro.discord.error.code': error.code,
											},
											error,
										},
									);
									return {
										content: getConfessionErrorMessage(code, {
											label: confession.channel.label,
											confessionId: confession.confessionId,
											channel: 'log channel',
											status: 'resent',
										}),
										resetLogChannelId: null,
									};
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

					return null;
				},
			);

			if (logResult !== null) {
				if (logResult.resetLogChannelId !== null) {
					const { resetLogChannelId } = logResult;
					await step.run(
						{ id: 'reset-log-channel-after-log-failure', name: 'Reset Log Channel' },
						async () => {
							await resetLogChannel(db, BigInt(resetLogChannelId));
							logger.warn(
								'Log channel reset',
								'spectro.inngest.confession_resend.log_channel_reset',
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
						try {
							await DiscordClient.editOriginalInteractionResponse(
								applicationId,
								interactionToken,
								{
									content: logResult.content,
								},
							);
						} catch (error) {
							if (error instanceof DiscordError) {
								switch (parseDiscordErrorCode(error.code)) {
									case ERROR_UNKNOWN_WEBHOOK:
									case ERROR_INVALID_WEBHOOK_TOKEN: {
										const wrapped = new NonRetriableError(
											'discord rejected original interaction response edit',
											{ cause: error },
										);
										logger.error(
											'Discord rejected original interaction response edit',
											'spectro.inngest.confession_resend.interaction_response.exception',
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

			const resendResult = await step.run(
				{ id: 'resend-confession', name: 'Resend Confession' },
				async () => {
					try {
						await DiscordClient.ENV.createMessage(
							confession.publishChannelId,
							createConfessionPayload(confession),
							`${eventId}:post`,
						);
					} catch (error) {
						if (error instanceof DiscordError) {
							const code = parseDiscordErrorCode(error.code);
							switch (code) {
								case ERROR_INVALID_FORM_BODY: {
									const wrapped = new NonRetriableError(
										'discord rejected createMessage nonce payload',
										{
											cause: error,
										},
									);
									logger.error(
										'Discord nonce validation failed while resending confession',
										'spectro.inngest.confession_resend.discord_message.exception',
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
										'spectro.inngest.confession_resend.publish_failure_recovered.exception',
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
										status: 'resent',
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

					return null;
				},
			);

			if (resendResult !== null) {
				await step.run(
					{
						id: 'edit-original-interaction-response-after-post',
						name: 'Edit Original Interaction Response',
					},
					async () => {
						try {
							await DiscordClient.editOriginalInteractionResponse(
								applicationId,
								interactionToken,
								{
									content: resendResult,
								},
							);
						} catch (error) {
							if (error instanceof DiscordError) {
								switch (parseDiscordErrorCode(error.code)) {
									case ERROR_UNKNOWN_WEBHOOK:
									case ERROR_INVALID_WEBHOOK_TOKEN: {
										const wrapped = new NonRetriableError(
											'discord rejected original interaction response edit',
											{ cause: error },
										);
										logger.error(
											'Discord rejected original interaction response edit',
											'spectro.inngest.confession_resend.interaction_response.exception',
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
