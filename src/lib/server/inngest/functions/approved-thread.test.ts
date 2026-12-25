import { describe, expect, test } from 'vitest';

import { selectApprovedThread } from './approved-thread.ts';

const FOR_PENDING = { pendingChannelThreadId: 1n, confessionInternalId: 2n, threadId: 3n };
const FOR_THREAD = { pendingChannelThreadId: 1n, confessionInternalId: 4n, threadId: 5n };

describe(selectApprovedThread, () => {
	test('prefers the thread that is already approved for the pending thread', () => {
		expect.assertions(1);
		expect(
			selectApprovedThread({
				approvedForPending: FOR_PENDING,
				approvedForThread: FOR_THREAD,
			}),
		).toStrictEqual({ resolution: 'existing-pending', approved: FOR_PENDING });
	});

	test('falls back to the approval of the Discord thread', () => {
		expect.assertions(1);
		expect(
			selectApprovedThread({ approvedForPending: null, approvedForThread: FOR_THREAD }),
		).toStrictEqual({ resolution: 'existing-thread', approved: FOR_THREAD });
	});

	test('finds no thread without an approval', () => {
		expect.assertions(1);
		expect(
			selectApprovedThread({ approvedForPending: null, approvedForThread: null }),
		).toBeNull();
	});
});
