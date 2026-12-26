import { DiscordClient } from '#lib/server/api/discord/index.ts';
import { db } from '#lib/server/database/index.ts';
import { inngest } from '#lib/server/inngest/client/index.ts';
import { respondToInteraction } from '#lib/server/inngest/functions/interaction-response.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

import { describeLockdown } from './describe.ts';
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

					if (disabled) {
						logger.info(
							'Confessions disabled',
							'spectro.inngest.channel_lockdown.confessions_disabled',
						);
					}

					return describeLockdown(disabled);
				},
			);

			await step.run(
				{
					id: 'edit-original-interaction-response',
					name: 'Edit Original Interaction Response',
				},
				async () => {
					await respondToInteraction(
						{
							logger,
							operation: 'original interaction response edit',
							eventName:
								'spectro.inngest.channel_lockdown.interaction_response.exception',
						},
						async () =>
							await DiscordClient.editOriginalInteractionResponse(
								applicationId,
								interactionToken,
								{ content, allowed_mentions: { parse: [] } },
							),
					);
				},
			);
			span.setAttribute('spectro.discord.interaction_response.edited', true);
		});
	},
);
