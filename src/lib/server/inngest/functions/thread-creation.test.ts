import { describe, expect, test } from 'vitest';

import {
	ERROR_MAX_ACTIVE_THREADS_REACHED,
	ERROR_MISSING_ACCESS,
	ERROR_MISSING_PERMISSIONS,
	ERROR_THREAD_ALREADY_CREATED_FOR_MESSAGE,
	ERROR_THREAD_LOCKED,
	ERROR_UNKNOWN_CHANNEL,
	ERROR_UNKNOWN_WEBHOOK,
} from '#lib/server/models/discord/errors.ts';

import { recoverThreadCreation } from './thread-creation.ts';

const CONFESSION = { label: 'Confession', confessionId: '42' };

describe(recoverThreadCreation, () => {
	test('reuses the existing thread of the parent message', () => {
		expect.assertions(1);
		expect(
			recoverThreadCreation(ERROR_THREAD_ALREADY_CREATED_FOR_MESSAGE, {
				...CONFESSION,
				parentMessageId: '300',
			}),
		).toStrictEqual({ ok: true, threadId: '300' });
	});

	test.for([
		{
			code: ERROR_THREAD_ALREADY_CREATED_FOR_MESSAGE,
			content:
				'Confession #42 has been submitted, but Discord already has a thread for the selected message.',
		},
		{
			code: ERROR_MAX_ACTIVE_THREADS_REACHED,
			content:
				'Confession #42 has been submitted, but Discord has reached the maximum number of active threads for this server.',
		},
		{
			code: ERROR_MISSING_PERMISSIONS,
			content:
				'Confession #42 has been submitted, but Spectro does not have permission to create the thread.',
		},
		{
			code: ERROR_UNKNOWN_CHANNEL,
			content:
				'Confession #42 has been submitted, but the channel for the Discord thread no longer exists.',
		},
		{
			code: ERROR_MISSING_ACCESS,
			content:
				'Confession #42 has been submitted, but Spectro cannot access the channel to create a thread.',
		},
		{
			code: ERROR_THREAD_LOCKED,
			content:
				'Confession #42 has been submitted, but Discord rejected the thread because it is locked.',
		},
	])('explains the refusal for code $code', ({ code, content }) => {
		expect.assertions(1);
		expect(recoverThreadCreation(code, { ...CONFESSION, parentMessageId: null })).toStrictEqual(
			{ ok: false, content },
		);
	});

	test('does not recover from an unexpected failure', () => {
		expect.assertions(1);
		expect(
			recoverThreadCreation(ERROR_UNKNOWN_WEBHOOK, { ...CONFESSION, parentMessageId: null }),
		).toBeNull();
	});
});
