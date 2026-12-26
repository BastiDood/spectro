import { strictEqual } from 'node:assert/strict';

import type { ConfessionVerdict } from '#lib/server/inngest/functions/process-confession-verdict/schema.ts';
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

/** Encodes a verdict button. Discord returns only the custom ID when a moderator clicks it. */
export function formatApprovalId(verdict: ConfessionVerdict, internalId: bigint) {
	switch (verdict) {
		case 'approve':
			return `publish:${internalId}`;
		case 'delete':
			return `delete:${internalId}`;
	}
}

/** @throws {MalformedCustomIdFormatError} If the custom ID does not name a verdict and a confession. */
export function parseApprovalId(customId: string) {
	const [key, internalId, ...rest] = customId.split(':');
	strictEqual(rest.length, 0);
	if (typeof key === 'undefined') MalformedCustomIdFormatError.throwNew(customId);
	if (typeof internalId === 'undefined') MalformedCustomIdFormatError.throwNew(customId);

	return { verdict: parseVerdict(key), internalId };
}

function parseVerdict(key: string): ConfessionVerdict {
	switch (key) {
		case 'publish':
			return 'approve';
		case 'delete':
			return 'delete';
		default:
			return MalformedCustomIdFormatError.throwNew(key);
	}
}
