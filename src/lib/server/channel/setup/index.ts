import { combineMasks, hasAllFlags } from '#lib/bits.ts';
import { DiscordClient } from '#lib/server/api/discord/index.ts';
import { db } from '#lib/server/database/index.ts';
import { inngest } from '#lib/server/inngest/client/index.ts';
import { respondToInteraction } from '#lib/server/interactions/respond/index.ts';
import { VIEW_CHANNEL, MANAGE_CHANNELS } from '#lib/server/models/discord/permission.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

import { ChannelSetupEvent } from './event.ts';
import { saveChannelSettings } from './query.ts';
import { createChannelSettings, describeSetup } from './settings.ts';

const SETUP_PERMISSIONS = combineMasks(VIEW_CHANNEL, MANAGE_CHANNELS);
const SERVICE_NAME = 'inngest.process-channel-setup';
const logger = Logger.byName(SERVICE_NAME);
const tracer = Tracer.byName(SERVICE_NAME);

export const processChannelSetup = inngest.createFunction(
	{
		id: 'discord/interaction.process-channel-setup',
		name: 'Process Channel Setup',
		triggers: ChannelSetupEvent,
	},
	async ({ event, step }) => {
		await tracer.asyncSpan('process-channel-setup-function', async span => {
			const { data } = event;
			const { applicationId, interactionToken } = data;

			span.setAttributes({
				'spectro.inngest.event.id': event.id,
				'spectro.inngest.event.name': event.name,
				'spectro.inngest.event.timestamp': event.ts,
				'spectro.channel.id': data.channelId,
				'spectro.guild.id': data.guildId,
				'spectro.log.channel.id': data.logChannelId,
				'spectro.target.channel.id': data.targetChannelId,
			});

			const content = await step.run(
				{ id: 'process-setup', name: 'Process Setup' },
				async () => {
					const settings = createChannelSettings(data);
					if (typeof settings === 'string') return settings;

					if (data.targetChannelId !== data.channelId) {
						const permissions = await DiscordClient.ENV.getChannelMemberPermissions(
							data.targetChannelId,
							data.moderatorId,
						);
						if (permissions === null) {
							return "Spectro couldn't verify your permissions in the target channel. Check that Spectro can access it and try again.";
						}
						if (!hasAllFlags(permissions, SETUP_PERMISSIONS)) {
							return 'You need **View Channel** and **Manage Channels** in the target channel to change its settings.';
						}
					}

					const saved = await saveChannelSettings(db, settings);
					logger.info(
						'Confessions enabled',
						'spectro.inngest.channel_setup.confessions_enabled',
					);

					return describeSetup(data.targetChannelId, saved);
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
								'spectro.inngest.channel_setup.interaction_response.exception',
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
