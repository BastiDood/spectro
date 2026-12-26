import { parse } from 'valibot';
import { expect, test } from 'vitest';

import { combineMasks } from '#lib/bits.ts';
import { MissingPermissionError } from '#lib/server/interactions/permission.ts';
import { CHANNEL_GUILD_TEXT, CHANNEL_GUILD_VOICE } from '#lib/server/models/discord/channel.ts';
import { RESPONSE_MODAL } from '#lib/server/models/discord/interaction-response/base.ts';
import { OPTION_CHANNEL } from '#lib/server/models/discord/interaction/application-command/chat-input/option/base.ts';
import { ModalComponents } from '#lib/server/models/discord/message/component/modal/index.ts';
import {
	VIEW_CHANNEL,
	MANAGE_CHANNELS,
	MANAGE_MESSAGES,
} from '#lib/server/models/discord/permission.ts';

import { handleSetup, parseSetupSubmission, resolveSetupTarget } from './index.ts';

const command = {
	moderatorId: '400',
	guildId: '1',
	permissions: MANAGE_CHANNELS,
	channel: { id: '100', type: CHANNEL_GUILD_TEXT },
} as const;

test.for([
	{ rgb: 255, color: '0000ff', values: ['require'], approval: true },
	{ rgb: 0, color: '000000', values: ['publish'], approval: false },
	{ rgb: null, color: null, values: [], approval: null },
])('submits the picker value $rgb and approval setting', ({ rgb, color, values, approval }) => {
	expect.assertions(4);
	const { data } = handleSetup({ ...command, options: [] });

	expect(data.components.map(({ component }) => component)).toContainEqual(
		expect.objectContaining({ channel_types: [CHANNEL_GUILD_TEXT] }),
	);

	const fields = parse(
		ModalComponents,
		data.components.map(({ component, type }) => ({
			type,
			component: {
				type: component.type,
				custom_id: component.custom_id,
				...submittedValue(component.custom_id, rgb, values),
			},
		})),
	);

	expect(() =>
		parseSetupSubmission(data.custom_id, fields, { '200': { type: CHANNEL_GUILD_VOICE } }),
	).toThrow(expect.objectContaining({ code: 'ERR_ASSERTION' }));
	expect(() => parseSetupSubmission(data.custom_id, fields, {})).toThrow(
		expect.objectContaining({ code: 'ERR_ASSERTION' }),
	);
	expect(
		parseSetupSubmission(data.custom_id, fields, { '200': { type: CHANNEL_GUILD_TEXT } }),
	).toStrictEqual({
		targetChannelId: '100',
		logChannelId: '200',
		label: rgb === null ? null : 'Secret',
		color,
		isApprovalRequired: approval,
	});
});

test('opens a blank modal directly for the selected channel', () => {
	expect.assertions(6);
	const { type, data } = handleSetup({
		...command,
		resolvedChannels: { 200: { permissions: combineMasks(MANAGE_CHANNELS, VIEW_CHANNEL) } },
		options: [{ type: OPTION_CHANNEL, name: 'confession-channel', value: '200' }],
	});
	expect(type).toBe(RESPONSE_MODAL);
	expect(data.custom_id).toBe('setup:200');
	const [selector, label, picker, ...rest] = data.components.map(({ component }) => component);
	expect(selector).toMatchObject({ required: true, channel_types: [CHANNEL_GUILD_TEXT] });
	expect(label).not.toHaveProperty('value');
	expect(picker).not.toHaveProperty('default');
	expect(rest).toMatchObject([{ custom_id: 'approval', required: false, min_values: 0 }]);
});

function submittedValue(id: string, rgb: number | null, values: string[]) {
	switch (id) {
		case 'log-channel':
			return { values: ['200'] };
		case 'approval':
			return { values };
		case 'color':
			return { value: rgb };
		case 'label':
			return { value: rgb === null ? '  ' : 'Secret' };
		default:
			throw new Error('Unexpected setup input');
	}
}

test('uses the current channel unless an explicit target is supplied', () => {
	expect.assertions(2);
	const channel = { type: CHANNEL_GUILD_TEXT, id: '100' } as const;
	expect(resolveSetupTarget(channel, [])).toBe('100');
	expect(
		resolveSetupTarget(channel, [
			{ type: OPTION_CHANNEL, name: 'confession-channel', value: '200' },
		]),
	).toBe('200');
});

test('requires Manage Channels in the selected channel even when allowed here', () => {
	expect.assertions(1);
	expect(() =>
		handleSetup({
			...command,
			resolvedChannels: { 200: { permissions: VIEW_CHANNEL } },
			options: [{ type: OPTION_CHANNEL, name: 'confession-channel', value: '200' }],
		}),
	).toThrow(new MissingPermissionError(MANAGE_CHANNELS));
});

test('checks permissions before opening the modal', () => {
	expect.assertions(1);
	expect(() => handleSetup({ ...command, options: [], permissions: MANAGE_MESSAGES })).toThrow(
		new MissingPermissionError(MANAGE_CHANNELS),
	);
});
