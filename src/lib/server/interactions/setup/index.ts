import assert, { strictEqual } from 'node:assert/strict';

import { inngest } from '#lib/server/inngest/client/index.ts';
import { ChannelSetupEvent } from '#lib/server/inngest/functions/process-channel-setup/schema.ts';
import {
	UnexpectedSetupArgumentError,
	UnexpectedSetupOptionTypeError,
} from '#lib/server/interactions/errors.ts';
import {
	CHANNEL_ANNOUNCEMENT_THREAD,
	CHANNEL_DIRECT_MESSAGE,
	CHANNEL_GROUP_DIRECT_MESSAGE,
	CHANNEL_GUILD_ANNOUNCEMENT,
	CHANNEL_GUILD_CATEGORY,
	CHANNEL_GUILD_DIRECTORY,
	CHANNEL_GUILD_FORUM,
	CHANNEL_GUILD_MEDIA,
	CHANNEL_GUILD_STAGE_VOICE,
	CHANNEL_GUILD_TEXT,
	CHANNEL_GUILD_VOICE,
	CHANNEL_PRIVATE_THREAD,
	CHANNEL_PUBLIC_THREAD,
	type Channel,
} from '#lib/server/models/discord/channel.ts';
import { RESPONSE_DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE } from '#lib/server/models/discord/interaction-response/base.ts';
import type { InteractionResponse } from '#lib/server/models/discord/interaction-response/index.ts';
import {
	OPTION_ATTACHMENT,
	OPTION_BOOLEAN,
	OPTION_CHANNEL,
	OPTION_INTEGER,
	OPTION_MENTIONABLE,
	OPTION_NUMBER,
	OPTION_ROLE,
	OPTION_STRING,
	OPTION_SUB_COMMAND,
	OPTION_SUB_COMMAND_GROUP,
	OPTION_USER,
} from '#lib/server/models/discord/interaction/application-command/chat-input/option/base.ts';
import type { InteractionApplicationCommandChatInputOption } from '#lib/server/models/discord/interaction/application-command/chat-input/option/index.ts';
import { EPHEMERAL } from '#lib/server/models/discord/message/flags.ts';
import type { Snowflake } from '#lib/server/models/discord/snowflake.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

const SERVICE_NAME = 'webhook.interaction.setup';
const tracer = Tracer.byName(SERVICE_NAME);

interface SetupRequest {
	timestamp: Date;
	applicationId: Snowflake;
	interactionToken: string;
	interactionId: Snowflake;
	resolvedChannels: Record<string, Pick<Channel, 'type'>>;
	guildId: Snowflake;
	channelId: Snowflake;
	defaultTargetChannelId: Snowflake;
	moderatorId: Snowflake;
	options: InteractionApplicationCommandChatInputOption[];
}

export async function handleSetup({
	timestamp,
	applicationId,
	interactionToken,
	interactionId,
	resolvedChannels,
	guildId,
	channelId,
	defaultTargetChannelId,
	moderatorId,
	options,
}: SetupRequest): Promise<InteractionResponse> {
	return await tracer.asyncSpan('handle-setup', async span => {
		span.setAttributes({
			'spectro.discord.guild.id': guildId,
			'spectro.discord.channel.id': channelId,
			'spectro.moderator.id': moderatorId,
		});

		let logChannelId: Snowflake | null = null;
		let targetChannelId: Snowflake | null = null;
		let label: string | null = null;
		let color: string | null = null;
		let isApprovalRequired: boolean | null = null;

		for (const option of options)
			switch (option.type) {
				case OPTION_CHANNEL:
					switch (option.name) {
						case 'log-channel':
							logChannelId = option.value;
							break;
						case 'confession-channel':
							targetChannelId = option.value;
							break;
						default:
							UnexpectedSetupArgumentError.throwNew(option.name);
					}
					break;
				case OPTION_STRING:
					switch (option.name) {
						case 'label':
							label = option.value;
							break;
						case 'color':
							color = option.value;
							break;
						default:
							UnexpectedSetupArgumentError.throwNew(option.name);
					}
					break;
				case OPTION_BOOLEAN:
					strictEqual(option.name, 'approval');
					isApprovalRequired = option.value;
					break;
				case OPTION_ATTACHMENT:
				case OPTION_INTEGER:
				case OPTION_MENTIONABLE:
				case OPTION_NUMBER:
				case OPTION_ROLE:
				case OPTION_SUB_COMMAND:
				case OPTION_SUB_COMMAND_GROUP:
				case OPTION_USER:
					UnexpectedSetupOptionTypeError.throwNew(option.type);
			}

		assert(logChannelId !== null);
		const effectiveTargetChannelId = targetChannelId ?? defaultTargetChannelId;

		const logChannel = resolvedChannels[logChannelId];
		assert(typeof logChannel !== 'undefined');
		switch (logChannel.type) {
			case CHANNEL_GUILD_TEXT:
			case CHANNEL_GUILD_VOICE:
				break;
			case CHANNEL_ANNOUNCEMENT_THREAD:
			case CHANNEL_DIRECT_MESSAGE:
			case CHANNEL_GROUP_DIRECT_MESSAGE:
			case CHANNEL_GUILD_ANNOUNCEMENT:
			case CHANNEL_GUILD_CATEGORY:
			case CHANNEL_GUILD_DIRECTORY:
			case CHANNEL_GUILD_FORUM:
			case CHANNEL_GUILD_MEDIA:
			case CHANNEL_GUILD_STAGE_VOICE:
			case CHANNEL_PRIVATE_THREAD:
			case CHANNEL_PUBLIC_THREAD:
				strictEqual(logChannel.type, CHANNEL_GUILD_TEXT);
		}

		if (targetChannelId !== null)
			span.setAttribute('spectro.discord.target_channel.id', targetChannelId);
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
					channelId,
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
		};
	});
}
