import { ok } from 'node:assert/strict';

import { is, SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, test } from 'vitest';

import type { NewChannel } from '#lib/server/database/models/index.ts';

import { createChannelSettings, createChannelUpdate, describeSetup } from './settings.ts';

const SETUP = {
	applicationId: '1',
	interactionToken: 'token',
	interactionId: '2',
	guildId: '100',
	channelId: '200',
	targetChannelId: '300',
	logChannelId: '400',
	label: null,
	color: null,
	isApprovalRequired: null,
};

const REQUIRED = { id: 300n, guildId: 100n, logChannelId: 400n, disabledAt: null };

describe(createChannelSettings, () => {
	test('enables the target channel and omits the settings that were not provided', () => {
		expect.assertions(1);
		expect(createChannelSettings(SETUP)).toStrictEqual(REQUIRED);
	});

	test('includes every provided setting', () => {
		expect.assertions(1);
		expect(
			createChannelSettings({
				...SETUP,
				label: 'Secret',
				color: '00Ff0a',
				isApprovalRequired: false,
			}),
		).toStrictEqual({
			...REQUIRED,
			label: 'Secret',
			color: '000000001111111100001010',
			isApprovalRequired: false,
		});
	});

	test.for(['zz0000', 'fff', '#00ff00', ''])('refuses the color "%s"', color => {
		expect.assertions(1);
		expect(createChannelSettings({ ...SETUP, color })).toContain('not a valid hex-encoded RGB');
	});
});

describe(createChannelUpdate, () => {
	test('keeps the settings that were not provided', () => {
		expect.assertions(1);
		expect(renderUpdate(REQUIRED)).toStrictEqual({
			logChannelId: 'excluded.log_channel_id',
			disabledAt: 'excluded.disabled_at',
		});
	});

	test('overwrites every provided setting', () => {
		expect.assertions(1);
		expect(
			renderUpdate({
				...REQUIRED,
				color: '000000001111111100001010',
				label: 'Secret',
				isApprovalRequired: false,
			}),
		).toStrictEqual({
			logChannelId: 'excluded.log_channel_id',
			disabledAt: 'excluded.disabled_at',
			color: 'excluded.color',
			label: 'excluded.label',
			isApprovalRequired: 'excluded.is_approval_required',
		});
	});
});

describe(describeSetup, () => {
	test('says whether confessions need approval', () => {
		expect.assertions(2);
		expect(describeSetup('300', { label: 'Secret', isApprovalRequired: true })).toBe(
			'Only approved confessions (labelled **Secret**) are now enabled for <#300>.',
		);
		expect(describeSetup('300', { label: 'Secret', isApprovalRequired: false })).toBe(
			'Any confessions (labelled **Secret**) are now enabled for <#300>.',
		);
	});
});

function renderUpdate(settings: NewChannel) {
	const dialect = new PgDialect();
	const rendered: Record<string, string> = {};
	for (const [name, value] of Object.entries(createChannelUpdate(settings))) {
		ok(is(value, SQL));
		const { sql } = dialect.sqlToQuery(value);
		rendered[name] = sql;
	}
	return rendered;
}
