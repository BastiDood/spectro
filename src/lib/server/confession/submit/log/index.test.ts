import { expect, test } from 'vitest';

import { getLogMode } from './index.ts';

test('offers verdict buttons only when approval is required', () => {
	expect.assertions(2);
	expect(getLogMode({ internalId: '9', approvedAt: '2026-05-15T00:00:00.000Z' })).toStrictEqual({
		type: 'published',
	});
	expect(getLogMode({ internalId: '9', approvedAt: null })).toStrictEqual({
		type: 'pending',
		internalId: 9n,
	});
});
