import { Buffer } from 'node:buffer';

import { verifyAsync } from '@noble/ed25519';
import { error } from '@sveltejs/kit';

import type { Logger } from '#lib/server/telemetry/logger/index.ts';

interface WebhookVerificationContext {
	logger: Logger;
	publicKey: Uint8Array;
	/** Names the webhook in the log events. */
	webhook: 'interaction' | 'webhook_event';
}

/**
 * Reads a Discord webhook request after verifying its signature.
 *
 * @throws {HttpError} If the request is malformed or Discord did not sign it.
 */
export async function verifyWebhookRequest(
	{ logger, publicKey, webhook }: WebhookVerificationContext,
	request: Request,
) {
	const ed25519 = request.headers.get('X-Signature-Ed25519');
	if (ed25519 === null) {
		logger.error(
			'Missing Ed25519 signature header',
			`spectro.discord.${webhook}.signature_header_missing`,
		);
		error(400);
	}

	const timestamp = request.headers.get('X-Signature-Timestamp');
	if (timestamp === null) {
		logger.error(
			'Missing timestamp header',
			`spectro.discord.${webhook}.timestamp_header_missing`,
		);
		error(400);
	}

	const contentType = request.headers.get('Content-Type');
	if (contentType === null || contentType !== 'application/json') {
		logger.error(
			'Invalid content type header',
			`spectro.discord.${webhook}.content_type_invalid`,
		);
		error(400);
	}

	const text = await request.text();
	const message = Buffer.from(timestamp + text);
	const signature = Buffer.from(ed25519, 'hex');
	const isVerified = await verifyAsync(signature, message, publicKey);
	if (!isVerified) {
		logger.error('Invalid signature', `spectro.discord.${webhook}.invalid_signature`);
		error(401);
	}

	const payload: unknown = JSON.parse(text);
	return { timestamp: new Date(Math.trunc(Number(timestamp)) * 1000), payload };
}
