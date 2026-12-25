import { AssertionError } from 'node:assert/strict';

import { describe, expect, test } from 'vitest';

import { UnsupportedConfessionChannelError } from '#lib/server/interactions/confession-context.ts';
import {
	CHANNEL_ANNOUNCEMENT_THREAD,
	CHANNEL_DIRECT_MESSAGE,
	CHANNEL_GROUP_DIRECT_MESSAGE,
	CHANNEL_GUILD_ANNOUNCEMENT,
	CHANNEL_GUILD_CATEGORY,
	CHANNEL_GUILD_DIRECTORY,
	CHANNEL_GUILD_FORUM,
	CHANNEL_GUILD_MEDIA,
	CHANNEL_GUILD_STAGE_VOICE,
	CHANNEL_GUILD_TEXT,
	CHANNEL_GUILD_VOICE,
	CHANNEL_PRIVATE_THREAD,
	CHANNEL_PUBLIC_THREAD,
} from '#lib/server/models/discord/channel.ts';
import {
	OPTION_ATTACHMENT,
	OPTION_BOOLEAN,
	OPTION_CHANNEL,
	OPTION_INTEGER,
	OPTION_MENTIONABLE,
	OPTION_NUMBER,
	OPTION_ROLE,
	OPTION_STRING,
	OPTION_USER,
} from '#lib/server/models/discord/interaction/application-command/chat-input/option/base.ts';

import { UnexpectedSetupArgumentError, UnexpectedSetupOptionTypeError } from './errors.ts';
import { assertLogChannelType, parseSetupOptions } from './options.ts';

const LOG_CHANNEL = { type: OPTION_CHANNEL, name: 'log-channel', value: '100' } as const;

const CURRENT = { id: '300', type: CHANNEL_GUILD_TEXT } as const;

describe(parseSetupOptions, () => {
	test('requires only the log channel', () => {
		expect.assertions(1);
		expect(parseSetupOptions(CURRENT, [LOG_CHANNEL])).toStrictEqual({
			logChannelId: '100',
			targetChannelId: null,
			effectiveTargetChannelId: '300',
			label: null,
			color: null,
			isApprovalRequired: null,
		});
	});

	test('reads every option', () => {
		expect.assertions(1);
		expect(
			parseSetupOptions(CURRENT, [
				LOG_CHANNEL,
				{ type: OPTION_CHANNEL, name: 'confession-channel', value: '200' },
				{ type: OPTION_STRING, name: 'label', value: 'Secret' },
				{ type: OPTION_STRING, name: 'color', value: '00ff00' },
				{ type: OPTION_BOOLEAN, name: 'approval', value: false },
			]),
		).toStrictEqual({
			logChannelId: '100',
			targetChannelId: '200',
			effectiveTargetChannelId: '200',
			label: 'Secret',
			color: '00ff00',
			isApprovalRequired: false,
		});
	});

	test('needs a supported current channel only as the fallback', () => {
		expect.assertions(2);
		const announcement = { id: '300', type: CHANNEL_GUILD_ANNOUNCEMENT } as const;
		const target = { type: OPTION_CHANNEL, name: 'confession-channel', value: '200' } as const;
		expect(parseSetupOptions(announcement, [LOG_CHANNEL, target])).toMatchObject({
			effectiveTargetChannelId: '200',
		});
		expect(() => parseSetupOptions(announcement, [LOG_CHANNEL])).toThrow(
			new UnsupportedConfessionChannelError(CHANNEL_GUILD_ANNOUNCEMENT),
		);
	});

	test('rejects a missing log channel', () => {
		expect.assertions(1);
		expect(() => parseSetupOptions(CURRENT, [])).toThrow(AssertionError);
	});

	test('rejects unknown option names', () => {
		expect.assertions(3);
		const value = 'x';
		expect(() =>
			parseSetupOptions(CURRENT, [{ type: OPTION_CHANNEL, name: 'other', value }]),
		).toThrow(new UnexpectedSetupArgumentError('other'));
		expect(() =>
			parseSetupOptions(CURRENT, [{ type: OPTION_STRING, name: 'other', value }]),
		).toThrow(new UnexpectedSetupArgumentError('other'));
		expect(() =>
			parseSetupOptions(CURRENT, [{ type: OPTION_BOOLEAN, name: 'other', value: true }]),
		).toThrow(
			new AssertionError({ actual: 'other', expected: 'approval', operator: 'strictEqual' }),
		);
	});

	test.for([
		{ type: OPTION_ATTACHMENT, name: 'label', value: '1' },
		{ type: OPTION_INTEGER, name: 'label', value: 1 },
		{ type: OPTION_MENTIONABLE, name: 'label', value: '1' },
		{ type: OPTION_NUMBER, name: 'label', value: 1 },
		{ type: OPTION_ROLE, name: 'label', value: '1' },
		{ type: OPTION_USER, name: 'label', value: '1' },
	] as const)('rejects the option type $type', option => {
		expect.assertions(1);
		expect(() => parseSetupOptions(CURRENT, [option])).toThrow(
			new UnexpectedSetupOptionTypeError(option.type),
		);
	});
});

describe(assertLogChannelType, () => {
	test.for([CHANNEL_GUILD_TEXT, CHANNEL_GUILD_VOICE] as const)(
		'accepts channel type %i',
		type => {
			expect.assertions(1);
			expect(() => {
				assertLogChannelType(type);
			}).not.toThrow();
		},
	);

	test.for([
		CHANNEL_ANNOUNCEMENT_THREAD,
		CHANNEL_PRIVATE_THREAD,
		CHANNEL_PUBLIC_THREAD,
		CHANNEL_DIRECT_MESSAGE,
		CHANNEL_GROUP_DIRECT_MESSAGE,
		CHANNEL_GUILD_ANNOUNCEMENT,
		CHANNEL_GUILD_CATEGORY,
		CHANNEL_GUILD_DIRECTORY,
		CHANNEL_GUILD_FORUM,
		CHANNEL_GUILD_MEDIA,
		CHANNEL_GUILD_STAGE_VOICE,
	] as const)('rejects channel type %i', type => {
		expect.assertions(1);
		expect(() => {
			assertLogChannelType(type);
		}).toThrow(
			new AssertionError({
				actual: type,
				expected: CHANNEL_GUILD_TEXT,
				operator: 'strictEqual',
			}),
		);
	});
});
