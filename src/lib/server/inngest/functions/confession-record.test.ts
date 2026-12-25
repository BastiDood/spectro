import { describe, expect, test } from 'vitest';

import { createConfessionRecord } from './confession-record.ts';

const CONFESSION = {
	confessionId: 42n,
	channelId: 100n,
	authorId: 200n,
	content: 'hello world',
	createdAt: new Date('2026-05-15T00:00:00.000Z'),
	approvedAt: null,
	parentMessageId: null,
	channel: {
		guildId: 300n,
		logChannelId: 400n,
		disabledAt: null,
		label: 'Confession',
		color: null,
	},
};

const ROW = {
	...CONFESSION,
	requestedThread: null,
	approvedThread: null,
	attachment: null,
	durableAttachment: null,
};

const THREAD = { id: 500n, title: 'Title', parentMessageId: null };

describe(createConfessionRecord, () => {
	test('keeps missing joins missing', () => {
		expect.assertions(1);
		expect(createConfessionRecord(ROW)).toStrictEqual({
			...CONFESSION,
			thread: null,
			attachment: null,
		});
	});

	test('links the requested thread to its approved thread', () => {
		expect.assertions(1);
		const { thread } = createConfessionRecord({
			...ROW,
			requestedThread: THREAD,
			approvedThread: { threadId: 600n },
		});
		expect(thread).toStrictEqual({ ...THREAD, approvedThreadId: 600n });
	});

	test('keeps a requested thread that has no approved thread', () => {
		expect.assertions(1);
		const { thread } = createConfessionRecord({ ...ROW, requestedThread: THREAD });
		expect(thread).toStrictEqual({ ...THREAD, approvedThreadId: null });
	});

	test('keeps an attachment without its durable copy', () => {
		expect.assertions(1);
		const { attachment } = createConfessionRecord({ ...ROW, attachment: { id: 9n } });
		expect(attachment).toStrictEqual({ id: 9n, durable: null });
	});
});
