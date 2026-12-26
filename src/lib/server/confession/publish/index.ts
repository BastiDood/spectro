import type { DiscordClient } from '#lib/server/api/discord/index.ts';
import type { SerializedDurableAttachment } from '#lib/server/confession/attachment.ts';
import {
	deliverMessage,
	type MessageDeliveryContext,
} from '#lib/server/confession/deliver/index.ts';
import {
	createConfessionPayload,
	createLogPayload,
	type ConfessionPayloadInput,
	type LogPayloadInput,
	type ResentLogPayload,
} from '#lib/server/confession/render/index.ts';

type Publisher = Pick<DiscordClient, 'createMessage'>;

interface Publication extends ConfessionPayloadInput {
	publishChannelId: string;
	attachments: SerializedDurableAttachment[];
}

interface ResendLog extends LogPayloadInput {
	channel: LogPayloadInput['channel'] & { logChannelId: string };
	attachments: SerializedDurableAttachment[];
}

export async function publishConfession(
	discord: Publisher,
	context: MessageDeliveryContext,
	confession: Publication,
	nonce: string,
) {
	return await deliverMessage(
		context,
		async () =>
			await discord.createMessage(
				confession.publishChannelId,
				createConfessionPayload(confession),
				nonce,
			),
	);
}

export async function publishResendLog(
	discord: Publisher,
	context: MessageDeliveryContext,
	confession: ResendLog,
	mode: ResentLogPayload,
	nonce: string,
) {
	return await deliverMessage(
		context,
		async () =>
			await discord.createMessage(
				confession.channel.logChannelId,
				createLogPayload(confession, mode),
				nonce,
			),
	);
}
