import { DiscordClient } from '#lib/server/api/discord/index.ts';
import {
	describeLogFailure,
	getUndeliverableReason,
	type LogFailure,
} from '#lib/server/confession/deliver/index.ts';
import { getLogDownloads, withDownloads } from '#lib/server/confession/download/index.ts';
import { publishConfession, publishResendLog } from '#lib/server/confession/publish/index.ts';
import { resetLogChannel } from '#lib/server/confession/reset-log-channel/index.ts';
import { ReplayBuffer } from '#lib/server/confession/transfer.ts';
import { db } from '#lib/server/database/index.ts';
import { inngest } from '#lib/server/inngest/client/index.ts';
import { respondToInteraction } from '#lib/server/interactions/respond/index.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

import { ConfessionResendEvent } from './event.ts';
import { loadResendConfession } from './query.ts';
import { createResendConfessionState, describeFailedResend } from './state.ts';

const SERVICE_NAME = 'inngest.process-confession-resend';
const logger = Logger.byName(SERVICE_NAME);
const tracer = Tracer.byName(SERVICE_NAME);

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
						{ confessionId, permissions: BigInt(data.memberPermissions) },
						loaded,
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
						await editInteractionResponse(DiscordClient, data, confession);
					},
				);

				return;
			}

			const delivering = {
				logger,
				activity: 'resending confession',
				eventName: 'spectro.inngest.confession_resend.discord_message.exception',
			};
			const resendResult = await step.run(
				{ id: 'resend-confession', name: 'Resend Confession' },
				async (): Promise<LogFailure | string | null> => {
					const downloads = await getLogDownloads(
						DiscordClient.ENV,
						confession.attachments,
					);
					if (typeof downloads === 'string') {
						return describeFailedResend(confession, downloads);
					}

					const replay = new ReplayBuffer();

					const log = await withDownloads(
						fetch,
						downloads,
						async sources =>
							await publishResendLog(
								DiscordClient.ENV,
								delivering,
								confession,
								{
									type: 'resent',
									moderatorId: BigInt(data.moderatorId),
									timestamp: new Date(event.ts),
								},
								`${eventId}:log`,
								replay.capture(sources),
							),
					);

					if (!log.delivered) {
						const { code, error } = log;
						const failure = describeLogFailure(code, confession.channelId);
						const details = {
							attributes: { 'spectro.discord.error.code': code },
							error,
						};
						if (failure.resetLogChannelId === null) {
							logger.warn(
								`Recovered Discord log-message failure code ${code}.`,
								'spectro.inngest.confession_resend.log_message_failure_recovered.exception',
								details,
							);
						} else {
							logger.warn(
								`Recovered Discord log-channel failure code ${code}.`,
								'spectro.inngest.confession_resend.log_channel_failure_recovered.exception',
								details,
							);
						}

						return failure;
					}

					const delivery = await publishConfession(
						DiscordClient.ENV,
						delivering,
						confession,
						`${eventId}:post`,
						replay.take(),
					);

					if (delivery.delivered) return null;

					const { code, error } = delivery;
					logger.warn(
						`Recovered Discord publish failure code ${code}.`,
						'spectro.inngest.confession_resend.publish_failure_recovered.exception',
						{ attributes: { 'spectro.discord.error.code': code }, error },
					);

					return describeFailedResend(
						confession,
						getUndeliverableReason(code, 'confession channel'),
					);
				},
			);

			if (resendResult !== null && typeof resendResult !== 'string') {
				if (resendResult.resetLogChannelId !== null) {
					const { resetLogChannelId } = resendResult;

					await step.run(
						{ id: 'reset-log-channel-after-log-failure', name: 'Reset Log Channel' },
						async () => {
							const reset = await resetLogChannel(db, {
								channelId: BigInt(resetLogChannelId),
								logChannelId: BigInt(confession.channel.logChannelId),
							});
							if (reset) {
								logger.warn(
									'Log channel reset',
									'spectro.inngest.confession_resend.log_channel_reset',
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
							describeFailedResend(confession, resendResult.reason),
						);
					},
				);

				return;
			}

			if (typeof resendResult === 'string') {
				await step.run(
					{
						id: 'edit-original-interaction-response-after-post',
						name: 'Edit Original Interaction Response',
					},
					async () => {
						await editInteractionResponse(DiscordClient, data, resendResult);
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
			eventName: 'spectro.inngest.confession_resend.interaction_response.exception',
		},
		async () =>
			await discord.editOriginalInteractionResponse(applicationId, interactionToken, {
				content,
				allowed_mentions: { parse: [] },
			}),
	);
}
