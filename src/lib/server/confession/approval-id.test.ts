import { describe, expect, test } from 'vitest';

import { formatApprovalId, MalformedCustomIdFormatError, parseApprovalId } from './approval-id.ts';

describe(parseApprovalId, () => {
	test.for(['approve', 'delete'] as const)('restores the %s button', verdict => {
		expect.assertions(1);
		expect(parseApprovalId(formatApprovalId(verdict, 42n))).toStrictEqual({
			verdict,
			internalId: '42',
		});
	});

	// Buttons in existing log messages keep their custom IDs forever.
	test.for([
		{ customId: 'publish:42', verdict: 'approve' },
		{ customId: 'delete:42', verdict: 'delete' },
	])('reads the existing button $customId', ({ customId, verdict }) => {
		expect.assertions(1);
		expect(parseApprovalId(customId)).toStrictEqual({ verdict, internalId: '42' });
	});

	test.for([
		{ customId: '', key: '' },
		{ customId: 'publish', key: 'publish' },
		{ customId: 'unknown:42', key: 'unknown' },
	])('rejects the malformed ID "$customId"', ({ customId, key }) => {
		expect.assertions(1);
		expect(() => parseApprovalId(customId)).toThrow(new MalformedCustomIdFormatError(key));
	});
});
