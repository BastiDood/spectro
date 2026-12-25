import { NonRetriableError } from 'inngest';

import { DiscordClient } from '#lib/server/api/discord.ts';
import { db } from '#lib/server/database/index.ts';
import { inngest } from '#lib/server/inngest/client/index.ts';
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
import { Logger } from '#lib/server/telemetry/logger/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

import { disableConfessionChannel } from './query.ts';
import { ChannelLockdownEvent } from './schema.ts';

const SERVICE_NAME = 'inngest.process-channel-lockdown';
const logger = Logger.byName(SERVICE_NAME);
const tracer = Tracer.byName(SERVICE_NAME);

export const processChannelLockdown = inngest.createFunction(
	{
		id: 'discord/interaction.process-channel-lockdown',
		name: 'Process Channel Lockdown',
		triggers: ChannelLockdownEvent,
	},
	async ({ event, step }) => {
		await tracer.asyncSpan('process-channel-lockdown-function', async span => {
			const { data } = event;
			const { applicationId, interactionToken } = data;

			span.setAttributes({
				'spectro.inngest.event.id': event.id,
				'spectro.inngest.event.name': event.name,
				'spectro.inngest.event.timestamp': event.ts,
				'spectro.channel.id': data.channelId,
			});

			const content = await step.run(
				{ id: 'process-lockdown', name: 'Process Lockdown' },
				async () => {
					const disabled = await disableConfessionChannel(
						db,
						BigInt(data.channelId),
						new Date(event.ts),
					);

					if (!disabled) return 'This has not yet been set up for confessions.';

					logger.info(
						'Confessions disabled',
						'spectro.inngest.channel_lockdown.confessions_disabled',
					);
					return 'Confessions have been temporarily disabled for this channel.';
				},
			);

			await step.run(
				{
					id: 'edit-original-interaction-response',
					name: 'Edit Original Interaction Response',
				},
				async () => {
					try {
						await DiscordClient.editOriginalInteractionResponse(
							applicationId,
							interactionToken,
							{
								content,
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
										'spectro.inngest.channel_lockdown.interaction_response.exception',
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
			span.setAttribute('spectro.discord.interaction_response.edited', true);
		});
	},
);
