import { hasAllFlags } from '#lib/bits.ts';
import { DiscordClient } from '#lib/server/api/discord.ts';
import { db } from '#lib/server/database/index.ts';
import { inngest } from '#lib/server/inngest/client/index.ts';
import {
	createConfessionPayload,
	createLogPayload,
} from '#lib/server/inngest/functions/confession-payload.ts';
import { respondToInteraction } from '#lib/server/inngest/functions/interaction-response.ts';
import { resetLogChannel } from '#lib/server/inngest/functions/log-channel.ts';
import {
	deliverMessage,
	describeLogFailure,
	getUndeliverableMessage,
	type LogFailure,
} from '#lib/server/inngest/functions/message-delivery.ts';
import { ATTACH_FILES } from '#lib/server/models/discord/permission.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

import { loadResendConfession } from './query.ts';
import { ConfessionResendEvent } from './schema.ts';
import { createResendConfessionState } from './state.ts';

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
			const logResult = await step.run(
				{ id: 'log-resent-confession', name: 'Log Resent Confession' },
				async (): Promise<LogFailure | null> => {
					const delivery = await deliverMessage(
						delivering,
						async () =>
							await DiscordClient.ENV.createMessage(
								confession.channel.logChannelId,
								createLogPayload(confession, {
									type: 'resent',
									moderatorId: BigInt(data.moderatorId),
									timestamp: new Date(),
								}),
								`${eventId}:log`,
							),
					);
					if (delivery.delivered) return null;

					const { code, error } = delivery;
					const failure = describeLogFailure(code, {
						label: confession.channel.label,
						confessionId: confession.confessionId,
						channelId: confession.channelId,
						status: 'resent',
					});
					const details = { attributes: { 'spectro.discord.error.code': code }, error };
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
						await editInteractionResponse(DiscordClient, data, logResult.content);
					},
				);
				return;
			}

			const resendResult = await step.run(
				{ id: 'resend-confession', name: 'Resend Confession' },
				async () => {
					const delivery = await deliverMessage(
						delivering,
						async () =>
							await DiscordClient.ENV.createMessage(
								confession.publishChannelId,
								createConfessionPayload(confession),
								`${eventId}:post`,
							),
					);
					if (delivery.delivered) return null;

					const { code, error } = delivery;
					logger.warn(
						`Recovered Discord publish failure code ${code}.`,
						'spectro.inngest.confession_resend.publish_failure_recovered.exception',
						{ attributes: { 'spectro.discord.error.code': code }, error },
					);
					return getUndeliverableMessage(code, {
						label: confession.channel.label,
						confessionId: confession.confessionId,
						channel: 'confession channel',
						status: 'resent',
					});
				},
			);

			if (resendResult !== null) {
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
			}),
	);
}
