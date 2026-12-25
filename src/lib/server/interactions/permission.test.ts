import { describe, expect, test } from 'vitest';

import { combineMasks } from '#lib/bits.ts';
import {
	MANAGE_CHANNELS,
	MANAGE_MESSAGES,
	SEND_MESSAGES,
} from '#lib/server/models/discord/permission.ts';

import { assertPermission } from './permission.ts';

describe(assertPermission, () => {
	test.for([
		{ scenario: 'only the required permission', permissions: MANAGE_CHANNELS },
		{
			scenario: 'other permissions as well',
			permissions: combineMasks(SEND_MESSAGES, MANAGE_CHANNELS, MANAGE_MESSAGES),
		},
	])('accepts a member with $scenario', ({ permissions }) => {
		expect.assertions(1);
		expect(() => assertPermission(permissions, MANAGE_CHANNELS)).not.toThrow();
	});
});
