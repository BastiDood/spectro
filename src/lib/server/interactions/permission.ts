import { hasAllFlags } from '#lib/bits.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';

const SERVICE_NAME = 'webhook.interaction.permission';
const logger = Logger.byName(SERVICE_NAME);

export class MissingPermissionError extends Error {
	override name = 'MissingPermissionError';
	readonly required: bigint;

	constructor(required: bigint, options?: ErrorOptions) {
		super(`The member does not have the required permissions: ${required}.`, options);
		this.required = required;
	}

	static throwNew(required: bigint): never {
		const error = new MissingPermissionError(required);
		logger.error(error.message, 'spectro.discord.interaction.permission.missing.exception', {
			attributes: { 'spectro.discord.permission.required': error.required.toString() },
			error,
		});
		throw error;
	}
}

/** Discord hides moderator commands from other members, but server settings can expose them. */
export function assertPermission(permissions: bigint, required: bigint) {
	if (!hasAllFlags(permissions, required)) MissingPermissionError.throwNew(required);
}
