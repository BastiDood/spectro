import { strictEqual } from 'node:assert/strict';

import { DISCORD_PUBLIC_KEY } from '$app/env/private';
import { verifyAsync } from '@noble/ed25519';
import { ATTR_ENDUSER_ID } from '@opentelemetry/semantic-conventions/incubating'; // Incubating: preserves the `enduser.id` log attribute.
import { error } from '@sveltejs/kit';
import { parse } from 'valibot';

import { handleApplicationAuthorized } from '#lib/server/events/application-authorized.ts';
import {
	INTEGRATION_GUILD,
	INTEGRATION_USER,
	WEBHOOK_EVENT,
	WEBHOOK_PING,
	Webhook,
} from '#lib/server/models/discord/event/index.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

const SERVICE_NAME = 'webhook.event';
const logger = Logger.byName(SERVICE_NAME);
const tracer = Tracer.byName(SERVICE_NAME);

export async function POST({ request }) {
	const ed25519 = request.headers.get('X-Signature-Ed25519');
	if (ed25519 === null) {
		logger.error(
			'Missing Ed25519 signature header',
			'spectro.discord.webhook_event.signature_header_missing',
		);
		error(400);
	}

	const timestamp = request.headers.get('X-Signature-Timestamp');
	if (timestamp === null) {
		logger.error(
			'Missing timestamp header',
			'spectro.discord.webhook_event.timestamp_header_missing',
		);
		error(400);
	}

	const datetime = new Date(Math.trunc(Number(timestamp)) * 1000);

	const contentType = request.headers.get('Content-Type');
	if (contentType === null || contentType !== 'application/json') {
		logger.error(
			'Invalid content type header',
			'spectro.discord.webhook_event.content_type_invalid',
		);
		error(400);
	}

	const text = await request.text();
	// eslint-disable-next-line @typescript-eslint/restrict-plus-operands -- Type-aware lints cannot see the `.svelte-kit/` request types.
	const message = Buffer.from(timestamp + text);
	const signature = Buffer.from(ed25519, 'hex');
	const isVerified = await verifyAsync(signature, message, DISCORD_PUBLIC_KEY);
	if (!isVerified) {
		logger.error('Invalid signature', 'spectro.discord.webhook_event.invalid_signature');
		error(401);
	}

	const event = parse(Webhook, JSON.parse(text));

	await tracer.asyncSpan('handle-webhook', async span => {
		span.setAttributes({
			'spectro.discord.webhook.event.type': event.type,
			'spectro.discord.application.id': event.application_id,
		});
		await handleWebhook(datetime, event);
		span.setAttribute('spectro.discord.webhook.handled', true);
	});

	return new Response(null, { status: 204 });
}

async function handleWebhook(timestamp: Date, webhook: Webhook) {
	switch (webhook.type) {
		case WEBHOOK_PING:
			break;
		case WEBHOOK_EVENT:
			strictEqual(webhook.event.type, 'APPLICATION_AUTHORIZED');
			switch (webhook.event.data.integration_type) {
				case INTEGRATION_GUILD:
					await handleApplicationAuthorized(timestamp, webhook.event.data.guild.id);
					break;
				case INTEGRATION_USER:
					logger.warn(
						'User installed application',
						'spectro.discord.webhook_event.user_installed',
						{ attributes: { [ATTR_ENDUSER_ID]: webhook.event.data.user.id } },
					);
					break;
			}
			break;
	}
}
