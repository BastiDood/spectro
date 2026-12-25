import { describe, expect, test } from 'vitest';

import {
	ERROR_INVALID_FORM_BODY,
	ERROR_MISSING_ACCESS,
	ERROR_MISSING_PERMISSIONS,
	ERROR_UNKNOWN_CHANNEL,
	ERROR_UNKNOWN_WEBHOOK,
} from '#lib/server/models/discord/errors.ts';

import {
	classifyDeliveryFailure,
	describeLogFailure,
	getUndeliverableReason,
} from './message-delivery.ts';

describe(classifyDeliveryFailure, () => {
	test.for([ERROR_UNKNOWN_CHANNEL, ERROR_MISSING_ACCESS, ERROR_MISSING_PERMISSIONS])(
		'reports an unavailable channel for code %i',
		code => {
			expect.assertions(1);
			expect(classifyDeliveryFailure(code)).toStrictEqual({
				type: 'channel-unavailable',
				code,
			});
		},
	);

	test('reports a rejected payload', () => {
		expect.assertions(1);
		expect(classifyDeliveryFailure(ERROR_INVALID_FORM_BODY)).toStrictEqual({
			type: 'payload-rejected',
		});
	});

	test.for([ERROR_UNKNOWN_WEBHOOK, 0])('does not recover from code %i', code => {
		expect.assertions(1);
		expect(classifyDeliveryFailure(code)).toStrictEqual({ type: 'unexpected' });
	});
});

describe(describeLogFailure, () => {
	test('resets a deleted log channel', () => {
		expect.assertions(1);
		expect(describeLogFailure(ERROR_UNKNOWN_CHANNEL, '100')).toStrictEqual({
			reason: 'the log channel no longer exists',
			resetLogChannelId: '100',
		});
	});

	test('keeps a log channel that Spectro cannot access', () => {
		expect.assertions(1);
		expect(describeLogFailure(ERROR_MISSING_ACCESS, '100')).toStrictEqual({
			reason: 'Spectro cannot access the log channel',
			resetLogChannelId: null,
		});
	});
});

describe(getUndeliverableReason, () => {
	test.for([
		{ code: ERROR_UNKNOWN_CHANNEL, reason: 'the confession channel no longer exists' },
		{ code: ERROR_MISSING_ACCESS, reason: 'Spectro cannot access the confession channel' },
		{
			code: ERROR_MISSING_PERMISSIONS,
			reason: "Spectro doesn't have permission to send messages in the confession channel",
		},
	] as const)('explains code $code', ({ code, reason }) => {
		expect.assertions(1);
		expect(getUndeliverableReason(code, 'confession channel')).toBe(reason);
	});
});
