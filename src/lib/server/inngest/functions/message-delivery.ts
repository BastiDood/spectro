import { NonRetriableError } from 'inngest';

import {
	DiscordError,
	ERROR_INVALID_FORM_BODY,
	ERROR_MISSING_ACCESS,
	ERROR_MISSING_PERMISSIONS,
	ERROR_UNKNOWN_CHANNEL,
	type UndeliverableErrorCode,
} from '#lib/server/models/discord/errors.ts';
import type { Message } from '#lib/server/models/discord/message/index.ts';
import type { Logger } from '#lib/server/telemetry/logger/index.ts';

interface MessageDeliveryContext {
	logger: Logger;
	/** Names the job in the log, such as `resending confession`. */
	activity: string;
	eventName: string;
}

interface DeliveredMessage {
	delivered: true;
	message: Message;
}

export interface UndeliverableMessage {
	delivered: false;
	code: UndeliverableErrorCode;
	error: DiscordError;
}

/**
 * Sends a channel message and reports an unavailable channel as a result.
 *
 * @throws {NonRetriableError} If Discord rejects the payload.
 */
export async function deliverMessage(
	{ logger, activity, eventName }: MessageDeliveryContext,
	send: () => Promise<Message>,
): Promise<DeliveredMessage | UndeliverableMessage> {
	try {
		return { delivered: true, message: await send() };
	} catch (error) {
		if (!(error instanceof DiscordError)) throw error;

		const failure = classifyDeliveryFailure(error.code);
		switch (failure.type) {
			case 'channel-unavailable':
				return { delivered: false, code: failure.code, error };
			case 'payload-rejected': {
				const wrapped = new NonRetriableError(
					'discord rejected createMessage nonce payload',
					{ cause: error },
				);
				logger.error(`Discord nonce validation failed while ${activity}`, eventName, {
					attributes: { 'spectro.discord.error.code': error.code },
					error: wrapped,
				});
				throw wrapped;
			}
			case 'unexpected':
				throw error;
		}
	}
}

interface UnavailableChannelFailure {
	type: 'channel-unavailable';
	code: UndeliverableErrorCode;
}

interface RejectedPayloadFailure {
	type: 'payload-rejected';
}

interface UnexpectedFailure {
	type: 'unexpected';
}

export type DeliveryFailure =
	| UnavailableChannelFailure
	| RejectedPayloadFailure
	| UnexpectedFailure;

/** Decides what a Discord error code means for a channel message. Only unexpected failures are retried. */
export function classifyDeliveryFailure(code: number): DeliveryFailure {
	switch (code) {
		case ERROR_UNKNOWN_CHANNEL:
		case ERROR_MISSING_ACCESS:
		case ERROR_MISSING_PERMISSIONS:
			return { type: 'channel-unavailable', code };
		case ERROR_INVALID_FORM_BODY:
			return { type: 'payload-rejected' };
		default:
			return { type: 'unexpected' };
	}
}

export interface LogFailure {
	/** Explains the failure to the user. */
	content: string;
	/** The confession channel whose log channel must be reset, or `null` to keep it. */
	resetLogChannelId: string | null;
}

interface LogFailureContext {
	label: string;
	confessionId: string;
	channelId: string;
	status: string;
}

/** Decides how to continue without a log message. Only a deleted log channel is reset. */
export function describeLogFailure(
	code: UndeliverableErrorCode,
	{ label, confessionId, channelId, status }: LogFailureContext,
): LogFailure {
	return {
		content: getUndeliverableMessage(code, {
			label,
			confessionId,
			channel: 'log channel',
			status,
		}),
		resetLogChannelId: code === ERROR_UNKNOWN_CHANNEL ? channelId : null,
	};
}

export type ConfessionChannel = 'confession channel' | 'log channel';

interface UndeliverableMessageContext {
	label: string;
	confessionId: string;
	channel: ConfessionChannel;
	status: string;
}

export function getUndeliverableMessage(
	code: UndeliverableErrorCode,
	{ label, confessionId, channel, status }: UndeliverableMessageContext,
) {
	switch (code) {
		case ERROR_UNKNOWN_CHANNEL:
			return `${label} #${confessionId} has been ${status}, but the ${channel} no longer exists.`;
		case ERROR_MISSING_ACCESS:
			return `${label} #${confessionId} has been ${status}, but Spectro cannot access the ${channel}.`;
		case ERROR_MISSING_PERMISSIONS:
			return `${label} #${confessionId} has been ${status}, but Spectro doesn't have permission to send messages in the ${channel}.`;
	}
}
