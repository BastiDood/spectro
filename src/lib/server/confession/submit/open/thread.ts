import { hasAllFlags } from '#lib/bits.ts';
import type { ConfessionDestination } from '#lib/server/channel/destination.ts';
import { RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE } from '#lib/server/models/discord/interaction-response/base.ts';
import type { InteractionResponse } from '#lib/server/models/discord/interaction-response/index.ts';
import { EPHEMERAL } from '#lib/server/models/discord/message/flags.ts';
import {
	CREATE_PUBLIC_THREADS,
	SEND_MESSAGES_IN_THREADS,
} from '#lib/server/models/discord/permission.ts';
import type { Snowflake } from '#lib/server/models/discord/snowflake.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

import { createConfessionModal } from './modal.ts';

const SERVICE_NAME = 'webhook.interaction.thread';
const tracer = Tracer.byName(SERVICE_NAME);

export function handleThread(
	destination: Pick<ConfessionDestination, 'channelId' | 'type'>,
	authorId: Snowflake,
	permissions: bigint,
) {
	return tracer.span('handle-thread', span => {
		span.setAttributes({
			'spectro.discord.channel.id': destination.channelId,
			'spectro.author.id': authorId,
		});

		switch (destination.type) {
			case 'channel':
				break;
			case 'thread':
				return {
					type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
					data: {
						flags: EPHEMERAL,
						allowed_mentions: { parse: [] },
						content: 'Use `/confess` to post anonymously inside this thread.',
					},
				} satisfies InteractionResponse;
			case 'voice':
				return {
					type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
					data: {
						flags: EPHEMERAL,
						allowed_mentions: { parse: [] },
						content: 'Anonymous threads are not supported in voice channels.',
					},
				} satisfies InteractionResponse;
		}

		if (!hasAllFlags(permissions, CREATE_PUBLIC_THREADS)) {
			return {
				type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
				data: {
					flags: EPHEMERAL,
					allowed_mentions: { parse: [] },
					content: 'You do not have permission to create public threads in this channel.',
				},
			} satisfies InteractionResponse;
		}

		return hasAllFlags(permissions, SEND_MESSAGES_IN_THREADS)
			? createConfessionModal({ mode: 'new-thread', channelId: destination.channelId })
			: ({
					type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
					data: {
						flags: EPHEMERAL,
						allowed_mentions: { parse: [] },
						content: 'You do not have permission to send messages in threads.',
					},
				} satisfies InteractionResponse);
	});
}
