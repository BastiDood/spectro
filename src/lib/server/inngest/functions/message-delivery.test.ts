import { describe, expect, test } from 'vitest';

import {
	ERROR_INVALID_FORM_BODY,
	ERROR_MISSING_ACCESS,
	ERROR_MISSING_PERMISSIONS,
	ERROR_UNKNOWN_CHANNEL,
	ERROR_UNKNOWN_WEBHOOK,
} from '#lib/server/models/discord/errors.ts';

import { classifyDeliveryFailure, describeLogFailure } from './message-delivery.ts';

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
	const context = {
		label: 'Confession',
		confessionId: '42',
		channelId: '100',
		status: 'published',
	};

	test('resets a deleted log channel', () => {
		expect.assertions(1);
		expect(describeLogFailure(ERROR_UNKNOWN_CHANNEL, context)).toStrictEqual({
			content: 'Confession #42 has been published, but the log channel no longer exists.',
			resetLogChannelId: '100',
		});
	});

	test('keeps a log channel that Spectro cannot access', () => {
		expect.assertions(1);
		expect(describeLogFailure(ERROR_MISSING_ACCESS, context)).toStrictEqual({
			content:
				'Confession #42 has been published, but Spectro cannot access the log channel.',
			resetLogChannelId: null,
		});
	});
});
