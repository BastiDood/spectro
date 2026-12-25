import { describe, expect, test } from 'vitest';

import {
	ERROR_MAX_ACTIVE_THREADS_REACHED,
	ERROR_MISSING_ACCESS,
	ERROR_MISSING_PERMISSIONS,
	ERROR_THREAD_ALREADY_CREATED_FOR_MESSAGE,
	ERROR_THREAD_LOCKED,
	ERROR_UNKNOWN_CHANNEL,
	ERROR_UNKNOWN_MESSAGE,
	ERROR_UNKNOWN_WEBHOOK,
} from '#lib/server/models/discord/errors.ts';

import { recoverThreadCreation } from './thread-creation.ts';

describe(recoverThreadCreation, () => {
	test('reuses the existing thread of the parent message', () => {
		expect.assertions(1);
		expect(
			recoverThreadCreation(ERROR_THREAD_ALREADY_CREATED_FOR_MESSAGE, '300'),
		).toStrictEqual({ ok: true, threadId: '300' });
	});

	test.for([
		{
			code: ERROR_THREAD_ALREADY_CREATED_FOR_MESSAGE,
			reason: 'Discord already has a thread for the selected message',
		},
		{
			code: ERROR_MAX_ACTIVE_THREADS_REACHED,
			reason: 'Discord has reached the maximum number of active threads for this server',
		},
		{
			code: ERROR_MISSING_PERMISSIONS,
			reason: 'Spectro does not have permission to create the thread',
		},
		{
			code: ERROR_UNKNOWN_CHANNEL,
			reason: 'the channel for the Discord thread no longer exists',
		},
		{
			code: ERROR_UNKNOWN_MESSAGE,
			reason: 'the message for the Discord thread no longer exists',
		},
		{
			code: ERROR_MISSING_ACCESS,
			reason: 'Spectro cannot access the channel to create a thread',
		},
		{
			code: ERROR_THREAD_LOCKED,
			reason: 'Discord rejected the thread because it is locked',
		},
	])('explains the refusal for code $code', ({ code, reason }) => {
		expect.assertions(1);
		expect(recoverThreadCreation(code, null)).toStrictEqual({ ok: false, reason });
	});

	test('does not recover from an unexpected failure', () => {
		expect.assertions(1);
		expect(recoverThreadCreation(ERROR_UNKNOWN_WEBHOOK, null)).toBeNull();
	});
});
