import { describe, expect, test } from 'vitest';

import { getPendingThreadKind } from './query.ts';

describe(getPendingThreadKind, () => {
	test('distinguishes threads that start from a message', () => {
		expect.assertions(2);
		expect(getPendingThreadKind(null)).toBe('new-thread');
		expect(getPendingThreadKind(600n)).toBe('new-thread-reply');
	});
});
