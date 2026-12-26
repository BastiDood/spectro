import { describe, expect, test } from 'vitest';

import { describeLockdown } from './describe.ts';

describe(describeLockdown, () => {
	test('says whether the channel was set up', () => {
		expect.assertions(2);
		expect(describeLockdown(true)).toBe(
			'Confessions have been temporarily disabled for this channel.',
		);
		expect(describeLockdown(false)).toBe('This has not yet been set up for confessions.');
	});
});
