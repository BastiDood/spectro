import { describe, expect, test } from 'vitest';

import { formatModalId, parseModalId } from './modal-id.ts';

describe(parseModalId, () => {
	test.for([
		{ mode: 'message', channelId: '100', threadId: null, parentMessageId: null },
		{ mode: 'message', channelId: '100', threadId: '200', parentMessageId: null },
		{ mode: 'message', channelId: '100', threadId: null, parentMessageId: '300' },
		{ mode: 'message', channelId: '100', threadId: '200', parentMessageId: '300' },
	] as const)('restores the message modal %o', modal => {
		expect.assertions(1);
		expect(parseModalId(formatModalId(modal))).toStrictEqual(modal);
	});

	test('restores the thread modals', () => {
		expect.assertions(2);
		expect(parseModalId(formatModalId({ mode: 'new-thread', channelId: '100' }))).toStrictEqual(
			{
				mode: 'new-thread',
				channelId: '100',
				threadId: null,
				parentMessageId: null,
			},
		);
		expect(
			parseModalId(
				formatModalId({
					mode: 'new-thread-reply',
					channelId: '100',
					parentMessageId: '300',
				}),
			),
		).toStrictEqual({
			mode: 'new-thread-reply',
			channelId: '100',
			threadId: null,
			parentMessageId: '300',
		});
	});
});
