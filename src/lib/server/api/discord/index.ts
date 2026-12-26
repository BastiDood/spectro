import { DISCORD_BOT_TOKEN } from '$app/env/private';
import {
	ATTR_HTTP_REQUEST_METHOD,
	ATTR_HTTP_RESPONSE_STATUS_CODE,
	ATTR_URL_PATH,
	HTTP_REQUEST_METHOD_VALUE_DELETE,
	HTTP_REQUEST_METHOD_VALUE_GET,
	HTTP_REQUEST_METHOD_VALUE_PATCH,
	HTTP_REQUEST_METHOD_VALUE_POST,
} from '@opentelemetry/semantic-conventions';
import { parse, object, pipe, string, toBigint } from 'valibot';

import {
	CHANNEL_PUBLIC_THREAD,
	Channel,
	type CreatePublicThread,
	type CreatePublicThreadFromMessage,
} from '#lib/server/models/discord/channel.ts';
import { DiscordError, DiscordErrorResponse } from '#lib/server/models/discord/errors.ts';
import {
	type CreateMessage,
	parseDiscordMessage,
} from '#lib/server/models/discord/message/index.ts';
import type { Snowflake } from '#lib/server/models/discord/snowflake.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

import { assertAlreadyDeleted } from './deletion.ts';
import { createMessageForm, type Upload } from './message-form.ts';
import { createDiscordNonce } from './nonce.ts';

const SERVICE_NAME = 'api.discord';
const logger = Logger.byName(SERVICE_NAME);
const tracer = Tracer.byName(SERVICE_NAME);

const MemberPermissions = object({ permissions: pipe(string(), toBigint()) });

interface PublicThreadFromMessage {
	channelId: Snowflake;
	messageId: Snowflake;
	name: string;
}

export class DiscordClient {
	static readonly #API_ORIGIN = 'https://discord.com';
	static readonly ENV = new DiscordClient(DISCORD_BOT_TOKEN);

	readonly #botToken: string;

	constructor(botToken: string) {
		this.#botToken = `Bot ${botToken}`;
	}

	async getChannelMemberPermissions(channelId: Snowflake, userId: Snowflake) {
		const path = `/api/v10/channels/${channelId}/permissions/member/${userId}`;
		return await tracer.asyncSpan('get-channel-member-permissions', async span => {
			span.setAttributes({
				[ATTR_HTTP_REQUEST_METHOD]: HTTP_REQUEST_METHOD_VALUE_GET,
				'spectro.discord.channel.id': channelId,
			});
			const response = await fetch(new URL(path, DiscordClient.#API_ORIGIN), {
				headers: { Authorization: this.#botToken },
			});
			span.setAttribute(ATTR_HTTP_RESPONSE_STATUS_CODE, response.status);
			switch (response.status) {
				case 403:
				case 404:
					await response.body?.cancel();
					return null;
			}

			const json: unknown = await response.json();

			if (!response.ok) {
				const { code, message } = parse(DiscordErrorResponse, json);
				throw new DiscordError(code, message);
			}

			const { permissions } = parse(MemberPermissions, json);
			return permissions;
		});
	}

	async getMessage(channelId: Snowflake, messageId: Snowflake) {
		const path = `/api/v10/channels/${channelId}/messages/${messageId}`;
		return await tracer.asyncSpan('get-message', async span => {
			span.setAttributes({
				[ATTR_HTTP_REQUEST_METHOD]: HTTP_REQUEST_METHOD_VALUE_GET,
				[ATTR_URL_PATH]: path,
				'spectro.discord.channel.id': channelId,
				'spectro.discord.message.id': messageId,
			});

			const response = await fetch(new URL(path, DiscordClient.#API_ORIGIN), {
				headers: { Authorization: this.#botToken },
			});
			span.setAttribute(ATTR_HTTP_RESPONSE_STATUS_CODE, response.status);
			switch (response.status) {
				case 403:
				case 404:
					await response.body?.cancel();
					return null;
			}

			const json: unknown = await response.json();

			if (!response.ok) {
				const { code, message } = parse(DiscordErrorResponse, json);
				throw new DiscordError(code, message);
			}

			return parseDiscordMessage(json);
		});
	}

	async createMessage(
		channelId: Snowflake,
		data: Omit<CreateMessage, 'attachments'>,
		idempotencySeed: string,
		files?: readonly Upload[],
	) {
		const path = `/api/v10/channels/${channelId}/messages`;
		return await tracer.asyncSpan('create-message', async span => {
			span.setAttributes({
				[ATTR_HTTP_REQUEST_METHOD]: HTTP_REQUEST_METHOD_VALUE_POST,
				[ATTR_URL_PATH]: path,
				'spectro.discord.channel.id': channelId,
				'spectro.idempotency.seed': idempotencySeed,
			});

			const nonce = await createDiscordNonce(idempotencySeed);
			span.setAttribute('spectro.idempotency.nonce', nonce);

			const payload = { ...data, nonce, enforce_nonce: true } satisfies CreateMessage;
			let response: Response;
			if (typeof files === 'undefined' || files.length === 0) {
				response = await fetch(`${DiscordClient.#API_ORIGIN}${path}`, {
					body: JSON.stringify(payload),
					method: HTTP_REQUEST_METHOD_VALUE_POST,
					headers: {
						Authorization: this.#botToken,
						'Content-Type': 'application/json',
					},
				});
			} else {
				response = await fetch(`${DiscordClient.#API_ORIGIN}${path}`, {
					method: HTTP_REQUEST_METHOD_VALUE_POST,
					body: createMessageForm(payload, files),
					// Prevent Undici from cloning the multipart stream for a potential redirect.
					redirect: 'error',
					headers: {
						Authorization: this.#botToken,
					},
				});
			}

			span.setAttribute(ATTR_HTTP_RESPONSE_STATUS_CODE, response.status);

			const json: unknown = await response.json();

			if (response.status !== 200) {
				const { code, message } = parse(DiscordErrorResponse, json);
				throw new DiscordError(code, message);
			}

			const parsed = parseDiscordMessage(json);
			span.setAttribute('spectro.discord.message.id', parsed.id);

			return parsed;
		});
	}

	async createPublicThread(channelId: Snowflake, name: string) {
		const path = `/api/v10/channels/${channelId}/threads`;
		return await tracer.asyncSpan('create-public-thread', async span => {
			span.setAttributes({
				[ATTR_HTTP_REQUEST_METHOD]: HTTP_REQUEST_METHOD_VALUE_POST,
				[ATTR_URL_PATH]: path,
				'spectro.discord.channel.id': channelId,
			});

			const response = await fetch(`${DiscordClient.#API_ORIGIN}${path}`, {
				body: JSON.stringify({
					name,
					type: CHANNEL_PUBLIC_THREAD,
				} satisfies CreatePublicThread),
				method: HTTP_REQUEST_METHOD_VALUE_POST,
				headers: {
					Authorization: this.#botToken,
					'Content-Type': 'application/json',
				},
			});

			span.setAttribute(ATTR_HTTP_RESPONSE_STATUS_CODE, response.status);

			const json: unknown = await response.json();

			if (response.status !== 201) {
				const { code, message } = parse(DiscordErrorResponse, json);
				throw new DiscordError(code, message);
			}

			const parsed = parse(Channel, json);
			span.setAttribute('spectro.discord.thread.id', parsed.id);

			return parsed;
		});
	}

	async createPublicThreadFromMessage({ channelId, messageId, name }: PublicThreadFromMessage) {
		const path = `/api/v10/channels/${channelId}/messages/${messageId}/threads`;
		return await tracer.asyncSpan('create-public-thread-from-message', async span => {
			span.setAttributes({
				[ATTR_HTTP_REQUEST_METHOD]: HTTP_REQUEST_METHOD_VALUE_POST,
				[ATTR_URL_PATH]: path,
				'spectro.discord.channel.id': channelId,
				'spectro.discord.message.id': messageId,
			});

			const response = await fetch(`${DiscordClient.#API_ORIGIN}${path}`, {
				body: JSON.stringify({ name } satisfies CreatePublicThreadFromMessage),
				method: HTTP_REQUEST_METHOD_VALUE_POST,
				headers: {
					Authorization: this.#botToken,
					'Content-Type': 'application/json',
				},
			});

			span.setAttribute(ATTR_HTTP_RESPONSE_STATUS_CODE, response.status);

			const json: unknown = await response.json();

			if (response.status !== 201) {
				const { code, message } = parse(DiscordErrorResponse, json);
				throw new DiscordError(code, message);
			}

			const parsed = parse(Channel, json);
			span.setAttribute('spectro.discord.thread.id', parsed.id);

			return parsed;
		});
	}

	static async createFollowupMessage(
		applicationId: Snowflake,
		interactionToken: string,
		data: Pick<CreateMessage, 'content' | 'allowed_mentions' | 'flags'>,
	) {
		const path = `/api/v10/webhooks/${applicationId}`;
		return await tracer.asyncSpan('create-followup-message', async span => {
			span.setAttributes({
				[ATTR_HTTP_REQUEST_METHOD]: HTTP_REQUEST_METHOD_VALUE_POST,
				[ATTR_URL_PATH]: `${path}/REDACTED`,
				'spectro.discord.application.id': applicationId,
			});

			const response = await fetch(
				`${DiscordClient.#API_ORIGIN}${path}/${interactionToken}`,
				{
					body: JSON.stringify(data),
					method: HTTP_REQUEST_METHOD_VALUE_POST,
					headers: { 'Content-Type': 'application/json' },
				},
			);

			span.setAttribute(ATTR_HTTP_RESPONSE_STATUS_CODE, response.status);
			if (response.status === 200) {
				const json: unknown = await response.json();
				const parsed = parseDiscordMessage(json);
				span.setAttribute('spectro.discord.message.id', parsed.id);
				return parsed;
			}

			const json: unknown = await response.json();
			const { code, message } = parse(DiscordErrorResponse, json);
			throw new DiscordError(code, message);
		});
	}

	static async editOriginalInteractionResponse(
		applicationId: Snowflake,
		interactionToken: string,
		data: Partial<CreateMessage>,
	) {
		const path = `/api/v10/webhooks/${applicationId}`;
		return await tracer.asyncSpan('edit-original-interaction-response', async span => {
			span.setAttributes({
				[ATTR_HTTP_REQUEST_METHOD]: HTTP_REQUEST_METHOD_VALUE_PATCH,
				[ATTR_URL_PATH]: `${path}/REDACTED/messages/@original`,
				'spectro.discord.application.id': applicationId,
			});

			const response = await fetch(
				`${DiscordClient.#API_ORIGIN}${path}/${interactionToken}/messages/@original`,
				{
					body: JSON.stringify(data),
					method: HTTP_REQUEST_METHOD_VALUE_PATCH,
					headers: { 'Content-Type': 'application/json' },
				},
			);

			span.setAttribute(ATTR_HTTP_RESPONSE_STATUS_CODE, response.status);
			if (response.status === 200) {
				const json: unknown = await response.json();
				const parsed = parseDiscordMessage(json);
				span.setAttribute('spectro.discord.message.id', parsed.id);
				return parsed;
			}

			const json: unknown = await response.json();
			const { code, message } = parse(DiscordErrorResponse, json);
			throw new DiscordError(code, message);
		});
	}

	/** Ensures that the original interaction response is gone. */
	static async deleteOriginalInteractionResponse(
		applicationId: Snowflake,
		interactionToken: string,
	) {
		const path = `/api/v10/webhooks/${applicationId}`;

		await tracer.asyncSpan('delete-original-interaction-response', async span => {
			span.setAttributes({
				[ATTR_HTTP_REQUEST_METHOD]: HTTP_REQUEST_METHOD_VALUE_DELETE,
				[ATTR_URL_PATH]: `${path}/REDACTED/messages/@original`,
				'spectro.discord.application.id': applicationId,
			});

			const response = await fetch(
				`${DiscordClient.#API_ORIGIN}${path}/${interactionToken}/messages/@original`,
				{ method: HTTP_REQUEST_METHOD_VALUE_DELETE },
			);

			span.setAttribute(ATTR_HTTP_RESPONSE_STATUS_CODE, response.status);
			if (response.status === 204) {
				span.setAttribute('spectro.discord.interaction_response.deleted', true);

				return;
			}

			const json: unknown = await response.json();
			const error = parse(DiscordErrorResponse, json);
			assertAlreadyDeleted(error);

			// The user can delete the ephemeral message before the job responds, leaving the webhook gone.
			span.setAttribute('spectro.discord.interaction_response.already_missing', true);
			logger.warn(
				'Original interaction response webhook is already gone',
				'spectro.discord.api.interaction_response_missing',
				{ attributes: { 'spectro.discord.error.code': error.code } },
			);
		});
	}
}
