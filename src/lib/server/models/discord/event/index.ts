import { array, type InferOutput, literal, object, string, variant } from 'valibot';

import { Snowflake } from '#lib/server/models/discord/snowflake.ts';
import { Timestamp } from '#lib/server/models/discord/timestamp.ts';
import { User } from '#lib/server/models/discord/user.ts';

import { Guild } from './guild.ts';

const BASE_WEBHOOK_ENTRIES = {
	version: literal(1),
	application_id: Snowflake,
};

export const WEBHOOK_PING = 0;
export const WEBHOOK_EVENT = 1;

export type WebhookType = typeof WEBHOOK_PING | typeof WEBHOOK_EVENT;

export type WebhookEventType =
	| 'APPLICATION_AUTHORIZED'
	| 'ENTITLEMENT_CREATE'
	| 'QUEST_USER_ENROLLMENT';

export const BaseWebhookEvent = object({ timestamp: Timestamp });

export const INTEGRATION_GUILD = 0;
export const INTEGRATION_USER = 1;

export type IntegrationType = typeof INTEGRATION_GUILD | typeof INTEGRATION_USER;

export const BaseWebhookEventApplicationAuthorizedData = object({
	user: User,
	scopes: array(string()),
});

export type Webhook = InferOutput<typeof Webhook>;
export const Webhook = variant('type', [
	object({
		...BASE_WEBHOOK_ENTRIES,
		type: literal(WEBHOOK_PING),
	}),
	object({
		...BASE_WEBHOOK_ENTRIES,
		type: literal(WEBHOOK_EVENT),
		event: variant('type', [
			object({
				...BaseWebhookEvent.entries,
				type: literal('APPLICATION_AUTHORIZED'),
				data: variant('integration_type', [
					object({
						...BaseWebhookEventApplicationAuthorizedData.entries,
						integration_type: literal(INTEGRATION_GUILD),
						guild: Guild,
					}),
					object({
						...BaseWebhookEventApplicationAuthorizedData.entries,
						integration_type: literal(INTEGRATION_USER),
					}),
				]),
			}),
		]),
	}),
]);
