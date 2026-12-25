import { strictEqual } from 'node:assert/strict';

import { DISCORD_PUBLIC_KEY } from '$app/env/private';
import { ATTR_ENDUSER_ID } from '@opentelemetry/semantic-conventions/incubating'; // Incubating: preserves the `enduser.id` log attribute.
import { parse } from 'valibot';

import { db } from '#lib/server/database/index.ts';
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
import { verifyWebhookRequest } from '#lib/server/webhook/verify.ts';

const SERVICE_NAME = 'webhook.event';
const logger = Logger.byName(SERVICE_NAME);
const tracer = Tracer.byName(SERVICE_NAME);

export async function POST({ request }) {
	const { timestamp, payload } = await verifyWebhookRequest(
		{ logger, publicKey: DISCORD_PUBLIC_KEY, webhook: 'webhook_event' },
		request,
	);
	const event = parse(Webhook, payload);

	await tracer.asyncSpan('handle-webhook', async span => {
		span.setAttributes({
			'spectro.discord.webhook.event.type': event.type,
			'spectro.discord.application.id': event.application_id,
		});
		await handleWebhook(timestamp, event);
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
					await handleApplicationAuthorized(db, timestamp, webhook.event.data.guild.id);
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
