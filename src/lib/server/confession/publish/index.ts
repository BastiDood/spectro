import type { DiscordClient } from '#lib/server/api/discord/index.ts';
import type { Upload } from '#lib/server/api/discord/message-form.ts';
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
}

interface ResendLog extends LogPayloadInput {
	channel: LogPayloadInput['channel'] & { logChannelId: string };
}

export async function publishConfession(
	discord: Publisher,
	context: MessageDeliveryContext,
	confession: Publication,
	nonce: string,
	files: readonly Upload[],
) {
	return await deliverMessage(
		context,
		async () =>
			await discord.createMessage(
				confession.publishChannelId,
				createConfessionPayload(confession),
				nonce,
				files,
			),
	);
}

export async function publishResendLog(
	discord: Publisher,
	context: MessageDeliveryContext,
	confession: ResendLog,
	mode: ResentLogPayload,
	nonce: string,
	files: readonly Upload[],
) {
	return await deliverMessage(
		context,
		async () =>
			await discord.createMessage(
				confession.channel.logChannelId,
				createLogPayload(confession, mode),
				nonce,
				files,
			),
	);
}
