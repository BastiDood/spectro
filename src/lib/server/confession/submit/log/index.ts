import { extname } from 'node:path';

import { NonRetriableError } from 'inngest';

import type { DiscordClient } from '#lib/server/api/discord/index.ts';
import type { Upload } from '#lib/server/api/discord/message-form.ts';
import {
	deliverMessage,
	describeLogFailure,
	type UndeliverableMessage,
} from '#lib/server/confession/deliver/index.ts';
import {
	createLogPayload,
	type PendingLogPayload,
	type PublishedLogPayload,
	type LogPayloadInput,
} from '#lib/server/confession/render/index.ts';
import type { RequestedAttachmentData } from '#lib/server/confession/submit/event.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';
import { parseDiscordAttachmentCdnUrl } from '#lib/url/discord.ts';

import { extractDurableAttachmentMetadata } from './uploads.ts';

const SERVICE_NAME = 'inngest.process-confession-submission';
const logger = Logger.byName(SERVICE_NAME);

const EXTENSION = /\.[a-z0-9]{1,12}$/iu;
const DELIVERING = {
	logger,
	activity: 'processing confession submission',
	eventName: 'spectro.inngest.confession_submission.discord_message.exception',
};

interface LogSubmission extends LogPayloadInput<RequestedAttachmentData> {
	internalId: string;
	approvedAt: string | null;
	channel: LogPayloadInput['channel'] & { logChannelId: string };
}

class InvalidUploadedAttachmentStateError extends NonRetriableError {
	override name = 'InvalidUploadedAttachmentStateError';
	readonly attachmentId: string;

	constructor(attachmentId: string) {
		super(`Uploaded attachment ${attachmentId} has an invalid URL.`);
		this.attachmentId = attachmentId;
	}

	static throwNew(attachmentId: string): never {
		const error = new InvalidUploadedAttachmentStateError(attachmentId);
		logger.error(
			error.message,
			'spectro.inngest.confession_submission.uploaded_attachment_invalid.exception',
			{ attributes: { 'spectro.attachment.id': error.attachmentId }, error },
		);
		throw error;
	}
}

export function nameUploads(attachments: RequestedAttachmentData[], confessionId: string) {
	return attachments.map((attachment, position) => {
		const { id, url, filename } = attachment;
		if (parseDiscordAttachmentCdnUrl(url) === null) {
			InvalidUploadedAttachmentStateError.throwNew(id);
		}

		if (typeof attachment.title === 'string') {
			if (attachments.length === 1) return attachment;

			const extension = extname(filename);
			const stem = filename.slice(0, filename.length - extension.length);
			return { ...attachment, filename: `${stem}-${position}${extension}` };
		}

		// Submissions made before the filename warning must keep their anonymous names.
		const match = EXTENSION.exec(filename);
		const suffix = match?.at(0) ?? '';
		const prefix = filename.startsWith('SPOILER_') ? 'SPOILER_' : '';

		return {
			...attachment,
			filename: `${prefix}confession-${confessionId}-${position + 1}${suffix}`,
		};
	});
}

/** Reupload the original files to the moderator log before publishing. */
export async function logConfession(
	discord: Pick<DiscordClient, 'createMessage'>,
	confession: LogSubmission,
	idempotencySeed: string,
	files: readonly Upload[],
) {
	const { attachments, channel } = confession;
	const payload = createLogPayload(confession, getLogMode(confession));
	const delivery = await deliverMessage(
		DELIVERING,
		async () =>
			await discord.createMessage(channel.logChannelId, payload, idempotencySeed, files),
	);

	return delivery.delivered
		? {
				logged: true as const,
				uploads: extractDurableAttachmentMetadata(delivery.message, attachments),
			}
		: recoverLogFailure(confession, delivery);
}

export function getLogMode({
	internalId,
	approvedAt,
}: Pick<LogSubmission, 'approvedAt' | 'internalId'>): PendingLogPayload | PublishedLogPayload {
	return approvedAt === null
		? { type: 'pending', internalId: BigInt(internalId) }
		: { type: 'published' };
}

function recoverLogFailure({ channelId }: LogSubmission, { code, error }: UndeliverableMessage) {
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

	return { logged: false as const, ...failure };
}
