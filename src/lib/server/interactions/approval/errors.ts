import { Logger } from '#lib/server/telemetry/logger/index.ts';

const SERVICE_NAME = 'webhook.interaction.error';
const logger = Logger.byName(SERVICE_NAME);

export class MalformedCustomIdFormatError extends Error {
	override name = 'MalformedCustomIdFormatError';
	readonly key: string;

	constructor(key: string, options?: ErrorOptions) {
		super(`Malformed custom ID contains key: ${key}.`, options);
		this.key = key;
	}

	static throwNew(key: string): never {
		const error = new MalformedCustomIdFormatError(key);
		logger.error(error.message, 'spectro.discord.interaction.custom_id.malformed.exception', {
			attributes: { 'spectro.discord.custom_id.key': error.key },
			error,
		});
		throw error;
	}
}
