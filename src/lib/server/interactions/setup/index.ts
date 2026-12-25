import { ok } from 'node:assert/strict';

import { inngest } from '#lib/server/inngest/client/index.ts';
import { ChannelSetupEvent } from '#lib/server/inngest/functions/process-channel-setup/schema.ts';
import type { ChannelRefInput } from '#lib/server/interactions/confession-context.ts';
import { assertPermission } from '#lib/server/interactions/permission.ts';
import type { Channel } from '#lib/server/models/discord/channel.ts';
import { RESPONSE_DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE } from '#lib/server/models/discord/interaction-response/base.ts';
import type { InteractionResponse } from '#lib/server/models/discord/interaction-response/index.ts';
import type { InteractionApplicationCommandChatInputOption } from '#lib/server/models/discord/interaction/application-command/chat-input/option/index.ts';
import { EPHEMERAL } from '#lib/server/models/discord/message/flags.ts';
import { MANAGE_CHANNELS } from '#lib/server/models/discord/permission.ts';
import type { Snowflake } from '#lib/server/models/discord/snowflake.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

import { assertLogChannelType, parseSetupOptions } from './options.ts';

const SERVICE_NAME = 'webhook.interaction.setup';
const tracer = Tracer.byName(SERVICE_NAME);

interface SetupRequest {
	timestamp: Date;
	applicationId: Snowflake;
	interactionToken: string;
	interactionId: Snowflake;
	permissions: bigint;
	resolvedChannels: Record<string, Pick<Channel, 'type'>>;
	guildId: Snowflake;
	channel: ChannelRefInput;
	moderatorId: Snowflake;
	options: InteractionApplicationCommandChatInputOption[];
}

export async function handleSetup({
	timestamp,
	applicationId,
	interactionToken,
	interactionId,
	permissions,
	resolvedChannels,
	guildId,
	channel,
	moderatorId,
	options,
}: SetupRequest) {
	return await tracer.asyncSpan('handle-setup', async span => {
		span.setAttributes({
			'spectro.discord.guild.id': guildId,
			'spectro.discord.channel.id': channel.id,
			'spectro.moderator.id': moderatorId,
		});

		assertPermission(permissions, MANAGE_CHANNELS);

		const {
			logChannelId,
			targetChannelId,
			effectiveTargetChannelId,
			label,
			color,
			isApprovalRequired,
		} = parseSetupOptions(channel, options);

		const logChannel = resolvedChannels[logChannelId];
		ok(typeof logChannel !== 'undefined');
		assertLogChannelType(logChannel.type);

		if (targetChannelId !== null) {
			span.setAttribute('spectro.discord.target_channel.id', targetChannelId);
		}
		span.setAttributes({
			'spectro.discord.log_channel.id': logChannelId,
			'spectro.discord.effective_channel.id': effectiveTargetChannelId,
		});

		const { ids } = await inngest.send(
			ChannelSetupEvent.create(
				{
					applicationId,
					interactionId,
					interactionToken,
					guildId,
					channelId: channel.id,
					targetChannelId: effectiveTargetChannelId,
					logChannelId,
					label,
					color,
					isApprovalRequired,
				},
				{ id: interactionId, ts: timestamp.valueOf() },
			),
		);

		span.setAttribute('spectro.inngest.event.ids', ids);

		return {
			type: RESPONSE_DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE,
			data: { flags: EPHEMERAL },
		} satisfies InteractionResponse;
	});
}
