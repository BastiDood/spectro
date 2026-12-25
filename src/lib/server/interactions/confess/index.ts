import { hasAllFlags } from '#lib/bits.ts';
import {
	type ConfessionChannelDestination,
	type ConfessionThreadDestination,
	type ConfessionVoiceDestination,
	UnsupportedConfessionChannelError,
} from '#lib/server/interactions/confession-context.ts';
import { createConfessionModal } from '#lib/server/interactions/confession-modal.ts';
import { RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE } from '#lib/server/models/discord/interaction-response/base.ts';
import type { InteractionResponse } from '#lib/server/models/discord/interaction-response/index.ts';
import { EPHEMERAL } from '#lib/server/models/discord/message/flags.ts';
import {
	MANAGE_THREADS,
	SEND_MESSAGES,
	SEND_MESSAGES_IN_THREADS,
} from '#lib/server/models/discord/permission.ts';
import type { Snowflake } from '#lib/server/models/discord/snowflake.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

const SERVICE_NAME = 'webhook.interaction.confess';
const tracer = Tracer.byName(SERVICE_NAME);

type ConfessionModalDestination =
	| Pick<ConfessionChannelDestination, 'channelId' | 'type'>
	| Pick<ConfessionThreadDestination, 'channelId' | 'isLocked' | 'threadId' | 'type'>
	| Pick<ConfessionVoiceDestination, 'channelId' | 'type'>;

export function handleConfess(
	destination: ConfessionModalDestination,
	authorId: Snowflake,
	permissions: bigint,
): InteractionResponse {
	try {
		return tracer.span('handle-confess', span => {
			span.setAttributes({
				'spectro.discord.channel.id': destination.channelId,
				'spectro.author.id': authorId,
			});

			let threadId: string | null = null;
			switch (destination.type) {
				case 'channel':
				case 'voice':
					if (hasAllFlags(permissions, SEND_MESSAGES)) break;
					return {
						type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
						data: {
							flags: EPHEMERAL,
							content:
								'You do not have permission to send confessions in this channel.',
						},
					};
				case 'thread':
					({ threadId } = destination);
					span.setAttribute('spectro.discord.thread.id', threadId);
					if (!hasAllFlags(permissions, SEND_MESSAGES_IN_THREADS)) {
						return {
							type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
							data: {
								flags: EPHEMERAL,
								content:
									'You do not have permission to send confessions in this thread.',
							},
						};
					}
					if (!destination.isLocked || hasAllFlags(permissions, MANAGE_THREADS)) break;
					return {
						type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
						data: {
							flags: EPHEMERAL,
							content:
								'You do not have permission to post anonymously in this locked thread.',
						},
					};
			}

			return createConfessionModal({
				channelId: destination.channelId,
				threadId,
				parentMessageId: null,
			});
		});
	} catch (error) {
		if (!(error instanceof UnsupportedConfessionChannelError)) throw error;
		return {
			type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
			data: { flags: EPHEMERAL, content: error.message },
		};
	}
}
