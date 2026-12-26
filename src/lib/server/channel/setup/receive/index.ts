import { doesNotMatch, strictEqual, ok } from 'node:assert/strict';

import {
	resolveConfessionChannelId,
	type ChannelRefInput,
} from '#lib/server/channel/destination.ts';
import { LINE_BREAK } from '#lib/server/channel/label.ts';
import { ChannelSetupEvent } from '#lib/server/channel/setup/event.ts';
import { inngest } from '#lib/server/inngest/client/index.ts';
import { assertPermission } from '#lib/server/interactions/permission.ts';
import { CHANNEL_GUILD_TEXT, type Channel } from '#lib/server/models/discord/channel.ts';
import {
	RESPONSE_MODAL,
	RESPONSE_DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE,
} from '#lib/server/models/discord/interaction-response/base.ts';
import type { InteractionResponse } from '#lib/server/models/discord/interaction-response/index.ts';
import { OPTION_CHANNEL } from '#lib/server/models/discord/interaction/application-command/chat-input/option/base.ts';
import type { InteractionApplicationCommandChatInputOption } from '#lib/server/models/discord/interaction/application-command/chat-input/option/index.ts';
import {
	COMPONENT_STRING_SELECT,
	COMPONENT_CHANNEL_SELECT,
	COMPONENT_COLOR_PICKER,
	COMPONENT_LABEL,
	COMPONENT_TEXT_INPUT,
} from '#lib/server/models/discord/message/component/base.ts';
import type { ModalComponents } from '#lib/server/models/discord/message/component/modal/index.ts';
import { TEXT_INPUT_SHORT } from '#lib/server/models/discord/message/component/text-input/index.ts';
import { EPHEMERAL } from '#lib/server/models/discord/message/flags.ts';
import { VIEW_CHANNEL, MANAGE_CHANNELS } from '#lib/server/models/discord/permission.ts';
import type { Snowflake } from '#lib/server/models/discord/snowflake.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

const ID = /^\d{1,20}$/u;
const SERVICE_NAME = 'webhook.interaction.setup';
const tracer = Tracer.byName(SERVICE_NAME);

interface SetupRequest {
	timestamp: Date;
	applicationId: Snowflake;
	interactionToken: string;
	interactionId: Snowflake;
	permissions: bigint;
	resolvedChannels: Record<string, Pick<Channel, 'type'>>;
	guildId: Snowflake;
	channel: ChannelRefInput;
	moderatorId: Snowflake;
}

interface SetupCommand extends Pick<
	SetupRequest,
	'guildId' | 'permissions' | 'channel' | 'moderatorId'
> {
	options: InteractionApplicationCommandChatInputOption[];
	resolvedChannels?: Record<string, Pick<Channel, 'permissions'>> | undefined;
}

export function handleSetup({
	guildId,
	permissions,
	channel,
	moderatorId,
	options,
	resolvedChannels,
}: SetupCommand) {
	return tracer.span('handle-setup', span => {
		span.setAttributes({
			'spectro.discord.guild.id': guildId,
			'spectro.discord.channel.id': channel.id,
			'spectro.moderator.id': moderatorId,
		});
		assertPermission(permissions, MANAGE_CHANNELS);

		const effectiveTargetChannelId = resolveSetupTarget(channel, options);

		if (options.length > 0) {
			const targetPermissions =
				resolvedChannels?.[effectiveTargetChannelId]?.permissions ?? 0n;
			assertPermission(targetPermissions, MANAGE_CHANNELS);
			assertPermission(targetPermissions, VIEW_CHANNEL);
		}
		span.setAttribute('spectro.discord.effective_channel.id', effectiveTargetChannelId);

		return createSetupModal(effectiveTargetChannelId);
	});
}

export function resolveSetupTarget(
	channel: ChannelRefInput,
	[option, ...rest]: InteractionApplicationCommandChatInputOption[],
) {
	strictEqual(rest.length, 0);

	if (typeof option === 'undefined') return resolveConfessionChannelId(channel);

	strictEqual(option.type, OPTION_CHANNEL);
	strictEqual(option.name, 'confession-channel');

	return option.value;
}

function createSetupModal(targetChannelId: string) {
	return {
		type: RESPONSE_MODAL,
		data: {
			title: 'Set Up Confessions',
			custom_id: `setup:${targetChannelId}`,
			components: [
				{
					type: COMPONENT_LABEL,
					label: 'Log Channel',
					description:
						'Choose a private staff text channel. Logs reveal who submitted each confession.',
					component: {
						type: COMPONENT_CHANNEL_SELECT,
						custom_id: 'log-channel',
						placeholder: 'Select a Private Channel',
						channel_types: [CHANNEL_GUILD_TEXT],
						required: true,
						min_values: 1,
						max_values: 1,
					},
				},
				{
					type: COMPONENT_LABEL,
					label: 'Confession Label',
					description: 'Leave blank to keep the current label or use Confession.',
					component: {
						type: COMPONENT_TEXT_INPUT,
						style: TEXT_INPUT_SHORT,
						custom_id: 'label',
						max_length: 60,
						required: false,
						placeholder: 'Enter a Custom Label',
					},
				},
				{
					type: COMPONENT_LABEL,
					label: 'Accent Color',
					description: 'Leave blank to keep the current color.',
					component: {
						type: COMPONENT_COLOR_PICKER,
						custom_id: 'color',
						required: false,
					},
				},
				{
					type: COMPONENT_LABEL,
					label: 'Moderator Approval',
					component: {
						type: COMPONENT_STRING_SELECT,
						custom_id: 'approval',
						required: false,
						min_values: 0,
						max_values: 1,
						placeholder: 'Keep Current Policy',
						options: [
							{ label: 'Require Approval', value: 'require' },
							{ label: 'Publish Immediately', value: 'publish' },
						],
					},
				},
			],
		},
	} satisfies InteractionResponse;
}

interface SetupSubmission extends SetupRequest {
	customId: string;
	components: ModalComponents;
}

export async function submitSetup({
	timestamp,
	applicationId,
	interactionToken,
	interactionId,
	permissions,
	guildId,
	channel,
	moderatorId,
	resolvedChannels,
	customId,
	components,
}: SetupSubmission) {
	return await tracer.asyncSpan('submit-setup', async span => {
		assertPermission(permissions, MANAGE_CHANNELS);
		span.setAttributes({
			'spectro.discord.guild.id': guildId,
			'spectro.discord.channel.id': channel.id,
			'spectro.moderator.id': moderatorId,
		});

		const settings = parseSetupSubmission(customId, components, resolvedChannels);
		span.setAttributes({
			'spectro.discord.log_channel.id': settings.logChannelId,
			'spectro.discord.effective_channel.id': settings.targetChannelId,
		});

		const { ids } = await inngest.send(
			ChannelSetupEvent.create(
				{
					applicationId,
					interactionId,
					interactionToken,
					moderatorId,
					guildId,
					channelId: channel.id,
					...settings,
				},
				{ id: interactionId, ts: timestamp.valueOf() },
			),
		);

		span.setAttribute('spectro.inngest.event.ids', ids);

		return {
			type: RESPONSE_DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE,
			data: { flags: EPHEMERAL },
		} satisfies InteractionResponse;
	});
}

export function parseSetupSubmission(
	customId: string,
	components: ModalComponents,
	resolvedChannels: SetupRequest['resolvedChannels'],
) {
	const [prefix, targetChannelId, ...extra] = customId.split(':');
	strictEqual(prefix, 'setup');
	strictEqual(extra.length, 0);
	ok(typeof targetChannelId === 'string' && ID.test(targetChannelId));

	const [selector, name, picker, approval, ...rest] = components;
	strictEqual(rest.length, 0);

	ok(
		selector?.type === COMPONENT_LABEL &&
			selector.component.type === COMPONENT_CHANNEL_SELECT &&
			selector.component.custom_id === 'log-channel',
	);

	const [logChannelId, ...others] = selector.component.values;
	strictEqual(others.length, 0);
	ok(typeof logChannelId === 'string' && ID.test(logChannelId));

	const log = resolvedChannels[logChannelId];
	ok(typeof log !== 'undefined');
	strictEqual(log.type, CHANNEL_GUILD_TEXT);

	ok(
		name?.type === COMPONENT_LABEL &&
			name.component.type === COMPONENT_TEXT_INPUT &&
			name.component.custom_id === 'label',
	);

	const label = name.component.value?.trim() ?? '';
	ok(label.length <= 60);
	doesNotMatch(label, LINE_BREAK);

	ok(
		picker?.type === COMPONENT_LABEL &&
			picker.component.type === COMPONENT_COLOR_PICKER &&
			picker.component.custom_id === 'color',
	);

	const rgb = picker.component.value;

	ok(
		approval?.type === COMPONENT_LABEL &&
			approval.component.type === COMPONENT_STRING_SELECT &&
			approval.component.custom_id === 'approval',
	);

	return {
		logChannelId,
		targetChannelId,
		isApprovalRequired: parseApproval(approval.component.values),
		label: label === '' ? null : label,
		color: rgb === null ? null : rgb.toString(16).padStart(6, '0'),
	};
}

function parseApproval([policy, ...rest]: string[]) {
	strictEqual(rest.length, 0);

	if (typeof policy === 'undefined') return null;
	if (policy === 'require') return true;

	strictEqual(policy, 'publish');
	return false;
}
