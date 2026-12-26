import type {
	ConfessionChannelDestination,
	ConfessionThreadDestination,
	ConfessionVoiceDestination,
} from '#lib/server/channel/destination.ts';
import { findThreadRefusal } from '#lib/server/confession/submit/thread-permission.ts';
import { RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE } from '#lib/server/models/discord/interaction-response/base.ts';
import type { InteractionResponseMessage } from '#lib/server/models/discord/interaction-response/message/index.ts';
import { EPHEMERAL } from '#lib/server/models/discord/message/flags.ts';
import type { Snowflake } from '#lib/server/models/discord/snowflake.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

import { createConfessionModal } from './modal.ts';

const SERVICE_NAME = 'webhook.interaction.thread-reply-modal';
const logger = Logger.byName(SERVICE_NAME);
const tracer = Tracer.byName(SERVICE_NAME);

type ThreadReplyModalDestination =
	| Pick<ConfessionChannelDestination, 'channelId' | 'type'>
	| Pick<ConfessionThreadDestination, 'channelId' | 'threadId' | 'type'>
	| Pick<ConfessionVoiceDestination, 'channelId' | 'type'>;

abstract class ThreadReplyModalError extends Error {
	override name = 'ThreadReplyError';
}

class ThreadReplyChannelMismatchError extends ThreadReplyModalError {
	override name = 'ThreadReplyChannelMismatchError';
	readonly channelId: Snowflake;
	readonly targetChannelId: Snowflake;

	constructor(channelId: Snowflake, targetChannelId: Snowflake) {
		super('You can only reply to messages in this channel.');
		this.channelId = channelId;
		this.targetChannelId = targetChannelId;
	}

	static throwNew(channelId: Snowflake, targetChannelId: Snowflake): never {
		const error = new ThreadReplyChannelMismatchError(channelId, targetChannelId);
		logger.error(
			error.message,
			'spectro.discord.interaction.thread_reply_modal.channel_mismatch.exception',
			{
				attributes: {
					'spectro.discord.channel.id': error.channelId,
					'spectro.discord.target_channel.id': error.targetChannelId,
				},
				error,
			},
		);
		throw error;
	}
}

class RecursiveThreadReplyError extends ThreadReplyModalError {
	override name = 'RecursiveThreadReplyError';

	constructor() {
		super('Use `/confess` to post anonymously inside this thread.');
	}

	static throwNew(): never {
		const error = new RecursiveThreadReplyError();
		logger.error(
			error.message,
			'spectro.discord.interaction.thread_reply_modal.recursive.exception',
			{ error },
		);
		throw error;
	}
}

interface ThreadReplyModalRequest {
	destination: ThreadReplyModalDestination;
	currentChannelId: Snowflake;
	messageId: Snowflake;
	messageChannelId: Snowflake;
	permissions: bigint;
}

export function handleThreadReplyModal({
	destination,
	currentChannelId,
	messageId,
	messageChannelId,
	permissions,
}: ThreadReplyModalRequest) {
	try {
		return renderThreadReplyModal({
			destination,
			currentChannelId,
			messageId,
			messageChannelId,
			permissions,
		});
	} catch (error) {
		if (!(error instanceof ThreadReplyModalError)) throw error;
		logger.warn(
			'Thread reply modal failure returned to the user',
			'spectro.discord.interaction.thread_reply_modal.failure_recovered.exception',
			{ error },
		);

		return {
			type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
			data: { flags: EPHEMERAL, allowed_mentions: { parse: [] }, content: error.message },
		} satisfies InteractionResponseMessage;
	}
}

function renderThreadReplyModal({
	destination,
	currentChannelId,
	messageId,
	messageChannelId,
	permissions,
}: ThreadReplyModalRequest) {
	return tracer.span('render-thread-reply-modal', span => {
		span.setAttributes({
			'spectro.discord.channel.id': destination.channelId,
			'spectro.discord.message.id': messageId,
		});

		switch (destination.type) {
			case 'channel':
				break;
			case 'thread':
				span.setAttribute('spectro.discord.thread.id', destination.threadId);

				return RecursiveThreadReplyError.throwNew();
			case 'voice':
				return {
					type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
					data: {
						flags: EPHEMERAL,
						allowed_mentions: { parse: [] },
						content: 'Anonymous threads are not supported in voice channels.',
					},
				} satisfies InteractionResponseMessage;
		}

		if (messageChannelId !== currentChannelId) {
			ThreadReplyChannelMismatchError.throwNew(currentChannelId, messageChannelId);
		}

		const refusal = findThreadRefusal(permissions, 'new-thread-reply');
		return refusal === null
			? createConfessionModal({
					mode: 'new-thread-reply',
					channelId: destination.channelId,
					parentMessageId: messageId,
				})
			: ({
					type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
					data: { flags: EPHEMERAL, allowed_mentions: { parse: [] }, content: refusal },
				} satisfies InteractionResponseMessage);
	});
}
