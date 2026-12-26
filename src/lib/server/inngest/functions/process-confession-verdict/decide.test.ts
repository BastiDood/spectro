import { describe, expect, test } from 'vitest';

import { findVerdictRefusal } from './decide.ts';

const DECIDED_AT = new Date('2026-05-15T12:00:00.000Z');
const EARLIER = new Date('2026-05-15T11:00:00.000Z');
const LATER = new Date('2026-05-15T13:00:00.000Z');

const PENDING = { approvedAt: null, channel: { disabledAt: null }, isAttachmentMissing: false };

describe(findVerdictRefusal, () => {
	test.for(['approve', 'delete'] as const)(
		'lets a moderator %s a pending confession',
		verdict => {
			expect.assertions(1);
			expect(findVerdictRefusal(PENDING, verdict, DECIDED_AT)).toBeNull();
		},
	);

	test('refuses to approve but not to delete a confession without its attachment', () => {
		expect.assertions(2);
		const confession = { ...PENDING, isAttachmentMissing: true };

		expect(findVerdictRefusal(confession, 'approve', DECIDED_AT)).toStrictEqual({
			type: 'attachment-missing',
		});
		expect(findVerdictRefusal(confession, 'delete', DECIDED_AT)).toBeNull();
	});

	test('refuses a verdict from the moment that the channel is disabled', () => {
		expect.assertions(2);
		const disabledNow = { ...PENDING, channel: { disabledAt: DECIDED_AT } };
		const disabledLater = { ...PENDING, channel: { disabledAt: LATER } };

		expect(findVerdictRefusal(disabledNow, 'approve', DECIDED_AT)).toStrictEqual({
			type: 'channel-disabled',
			disabledAt: DECIDED_AT,
		});
		expect(findVerdictRefusal(disabledLater, 'approve', DECIDED_AT)).toBeNull();
	});

	test.for(['approve', 'delete'] as const)('refuses to %s an approved confession', verdict => {
		expect.assertions(1);
		const confession = { ...PENDING, approvedAt: EARLIER };

		expect(findVerdictRefusal(confession, verdict, DECIDED_AT)).toStrictEqual({
			type: 'already-approved',
			approvedAt: EARLIER,
		});
	});
});
