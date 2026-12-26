import { describe, expect, test } from 'vitest';

import { AlreadyApprovedApprovalError } from './state/index.ts';
import { recoverVerdictFailure } from './decide.ts';

const DECIDED_AT = new Date('2026-05-16T00:00:00.000Z');

describe(recoverVerdictFailure, () => {
	test('explains a refused verdict to the moderator', async () => {
		expect.assertions(1);
		const refusal = new AlreadyApprovedApprovalError(DECIDED_AT);

		await expect(
			recoverVerdictFailure(() => {
				throw refusal;
			}),
		).resolves.toBe(refusal.message);
	});

	test('does not hide other failures', async () => {
		expect.assertions(1);
		const failure = new Error('connection lost');

		await expect(
			recoverVerdictFailure(() => {
				throw failure;
			}),
		).rejects.toBe(failure);
	});
});
