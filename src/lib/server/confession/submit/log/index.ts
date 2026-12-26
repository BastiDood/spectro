import { NonRetriableError } from 'inngest';

import type { DiscordClient } from '#lib/server/api/discord/index.ts';
import { UPLOAD_LIMIT_BYTES } from '#lib/server/api/discord/message-form.ts';
import { downloadDiscordAttachment } from '#lib/server/confession/submit/log/download/index.ts';
import { createLogPayload } from '#lib/server/inngest/functions/confession-payload.ts';
import {
	deliverMessage,
	describeLogFailure,
	type UndeliverableMessage,
} from '#lib/server/confession/deliver/index.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';
import { parseDiscordAttachmentCdnUrl } from '#lib/url/discord.ts';

import { extractDurableAttachmentMetadata } from '#lib/server/inngest/functions/process-confession-submission/attachment/durable.ts';
import {
	type FailedLogConfessionResult,
	getLogMode,
	InvalidUploadedAttachmentStateError,
	type LogConfessionResult,
	type SerializedConfessionForProcess,
} from '#lib/server/confession/submit/state.ts';

const SERVICE_NAME = 'inngest.process-confession-submission';
const logger = Logger.byName(SERVICE_NAME);

const DELIVERING = {
	logger,
	activity: 'processing confession submission',
	eventName: 'spectro.inngest.confession_submission.discord_message.exception',
};

/** Logs a confession for the moderators. The log message also stores the durable copy of the attachment. */
export async function logConfession(
	discord: Pick<DiscordClient, 'createMessage'>,
	confession: SerializedConfessionForProcess,
	idempotencySeed: string,
): Promise<LogConfessionResult> {
	const { attachment, channel, internalId } = confession;
	const mode = getLogMode(confession);

	if (attachment === null) {
		const delivery = await deliverMessage(
			DELIVERING,
			async () =>
				await discord.createMessage(
					channel.logChannelId,
					createLogPayload(confession, mode),
					idempotencySeed,
				),
		);
		return delivery.delivered
			? { logged: true, attachmentId: null, durableAttachment: null }
			: recoverLogFailure(confession, delivery);
	}

	const { url, id, filename, contentType } = attachment;
	if (parseDiscordAttachmentCdnUrl(url) === null) {
		InvalidUploadedAttachmentStateError.throwNew(id);
	}

	const data = await downloadDiscordAttachment(await fetch(url), UPLOAD_LIMIT_BYTES);
	const delivery = await deliverMessage(
		DELIVERING,
		async () =>
			await discord.createMessage(
				channel.logChannelId,
				createLogPayload(confession, mode, `attachment://${filename}`),
				idempotencySeed,
				[{ contentType, data, filename }],
			),
	);
	if (!delivery.delivered) return recoverLogFailure(confession, delivery);

	const durableAttachment = extractDurableAttachmentMetadata(delivery.message);
	if (durableAttachment !== null) return { logged: true, attachmentId: id, durableAttachment };

	const error = new NonRetriableError('durable attachment not found');
	logger.error(
		'Durable attachment was not found after log upload',
		'spectro.inngest.confession_submission.durable_attachment_missing',
		{
			attributes: {
				'spectro.confession.internal.id': internalId,
				'spectro.attachment.id': id,
			},
		},
	);
	throw error;
}

function recoverLogFailure(
	{ channelId }: SerializedConfessionForProcess,
	{ code, error }: UndeliverableMessage,
): FailedLogConfessionResult {
	const failure = describeLogFailure(code, channelId);
	const details = { attributes: { 'spectro.discord.error.code': code }, error };
	if (failure.resetLogChannelId === null) {
		logger.warn(
			`Recovered Discord log-message failure code ${code}.`,
			'spectro.inngest.confession_submission.log_message_failure_recovered.exception',
			details,
		);
	} else {
		logger.warn(
			`Recovered Discord log-channel failure code ${code}.`,
			'spectro.inngest.confession_submission.log_channel_failure_recovered.exception',
			details,
		);
	}

	return { logged: false, ...failure };
}
