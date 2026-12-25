import { describe, expect, test } from 'vitest';

import { mapConfessionSubmissionChannel } from './state.ts';

const SUBMITTED_AT = new Date('2026-05-15T12:00:00.000Z');
const LATER = new Date('2026-05-15T13:00:00.000Z');

const CHANNEL = {
	guildId: 100n,
	logChannelId: 200n,
	disabledAt: null,
	isApprovalRequired: false,
	label: 'Confession',
	color: null,
};

describe(mapConfessionSubmissionChannel, () => {
	test('accepts confessions submitted before the channel was disabled', () => {
		expect.assertions(1);
		const channel = { ...CHANNEL, disabledAt: LATER };
		expect(mapConfessionSubmissionChannel(channel, SUBMITTED_AT)).toStrictEqual(channel);
	});

	test('refuses an unconfigured channel', () => {
		expect.assertions(1);
		expect(mapConfessionSubmissionChannel(void 0, SUBMITTED_AT)).toContain('not been set up');
	});

	test.for([
		{
			scenario: 'a channel disabled at that moment',
			channel: { ...CHANNEL, disabledAt: SUBMITTED_AT },
			reason: 'temporarily disabled',
		},
		{
			scenario: 'a channel without a log',
			channel: { ...CHANNEL, logChannelId: null },
			reason: 'configured a confession log',
		},
	])('refuses $scenario', ({ channel, reason }) => {
		expect.assertions(1);
		expect(mapConfessionSubmissionChannel(channel, SUBMITTED_AT)).toContain(reason);
	});
});
