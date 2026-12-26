import type { DiscordClient } from '#lib/server/api/discord/index.ts';
import {
	DiscordError,
	ERROR_MAX_ACTIVE_THREADS_REACHED,
	ERROR_MISSING_ACCESS,
	ERROR_MISSING_PERMISSIONS,
	ERROR_THREAD_ALREADY_CREATED_FOR_MESSAGE,
	ERROR_THREAD_LOCKED,
	ERROR_UNKNOWN_CHANNEL,
	ERROR_UNKNOWN_MESSAGE,
	type ThreadCreationErrorCode,
} from '#lib/server/models/discord/errors.ts';
import type { Snowflake } from '#lib/server/models/discord/snowflake.ts';
import type { Logger } from '#lib/server/telemetry/logger/index.ts';

interface CreatedThreadResult {
	ok: true;
	threadId: Snowflake;
}

interface FailedThreadCreationResult {
	ok: false;
	/** Completes a sentence, such as "… has been submitted, but". */
	reason: string;
}

export type ThreadCreationResult = CreatedThreadResult | FailedThreadCreationResult;

interface ThreadCreationContext {
	discord: Pick<DiscordClient, 'createPublicThread' | 'createPublicThreadFromMessage'>;
	logger: Logger;
	eventName: string;
}

interface ConfessionThreadRequest {
	channelId: Snowflake;
	/** The message that the thread starts from, or `null` for a standalone thread. */
	parentMessageId: Snowflake | null;
	title: string;
}

/** Creates the public thread that a confession starts, or reuses the thread of its parent message. */
export async function createConfessionThread(
	{ discord, logger, eventName }: ThreadCreationContext,
	{ channelId, parentMessageId, title }: ConfessionThreadRequest,
): Promise<ThreadCreationResult> {
	try {
		const { id } =
			parentMessageId === null
				? await discord.createPublicThread(channelId, title)
				: await discord.createPublicThreadFromMessage({
						channelId,
						messageId: parentMessageId,
						name: title,
					});
		return { ok: true, threadId: id };
	} catch (error) {
		if (!(error instanceof DiscordError)) throw error;

		const recovery = recoverThreadCreation(error.code, parentMessageId);
		if (recovery === null) throw error;

		logger.warn(`Recovered Discord thread creation failure code ${error.code}.`, eventName, {
			attributes: { 'spectro.discord.error.code': error.code },
			error,
		});

		return recovery;
	}
}

/** Decides how to continue after Discord refuses to create a thread, or returns `null` for an unexpected failure. */
export function recoverThreadCreation(
	code: number,
	parentMessageId: Snowflake | null,
): ThreadCreationResult | null {
	switch (code) {
		case ERROR_THREAD_ALREADY_CREATED_FOR_MESSAGE:
			// Discord gives a thread the ID of the message that it starts from.
			if (parentMessageId !== null) return { ok: true, threadId: parentMessageId };
			break;
		case ERROR_UNKNOWN_CHANNEL:
		case ERROR_UNKNOWN_MESSAGE:
		case ERROR_MISSING_ACCESS:
		case ERROR_MISSING_PERMISSIONS:
		case ERROR_THREAD_LOCKED:
		case ERROR_MAX_ACTIVE_THREADS_REACHED:
			break;
		default:
			return null;
	}

	return { ok: false, reason: getThreadCreationFailureReason(code) };
}

function getThreadCreationFailureReason(code: ThreadCreationErrorCode) {
	switch (code) {
		case ERROR_UNKNOWN_CHANNEL:
			return 'the channel for the Discord thread no longer exists';
		case ERROR_UNKNOWN_MESSAGE:
			return 'the message for the Discord thread no longer exists';
		case ERROR_MISSING_ACCESS:
			return 'Spectro cannot access the channel to create a thread';
		case ERROR_MISSING_PERMISSIONS:
			return 'Spectro does not have permission to create the thread';
		case ERROR_THREAD_ALREADY_CREATED_FOR_MESSAGE:
			return 'Discord already has a thread for the selected message';
		case ERROR_THREAD_LOCKED:
			return 'Discord rejected the thread because it is locked';
		case ERROR_MAX_ACTIVE_THREADS_REACHED:
			return 'Discord has reached the maximum number of active threads for this server';
	}
}
