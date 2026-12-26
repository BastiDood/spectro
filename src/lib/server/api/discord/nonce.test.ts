import { describe, expect, test } from 'vitest';

import { createDiscordNonce } from './nonce.ts';

const EVENT_ID = '01KRN5Y7W0ZJ3M8Q4T6V9X2B1C';

describe(createDiscordNonce, () => {
	test('repeats the nonce when a message is retried', async () => {
		expect.assertions(1);
		const nonce = await createDiscordNonce(`${EVENT_ID}:post`);

		await expect(createDiscordNonce(`${EVENT_ID}:post`)).resolves.toBe(nonce);
	});

	test('separates messages that come from the same event', async () => {
		expect.assertions(1);
		const postNonce = await createDiscordNonce(`${EVENT_ID}:post`);
		const logNonce = await createDiscordNonce(`${EVENT_ID}:log`);
		expect(logNonce).not.toBe(postNonce);
	});

	test('fits the length that Discord accepts', async () => {
		expect.assertions(1);
		const { length } = await createDiscordNonce(`${EVENT_ID}:post`);
		expect(length).toBeLessThanOrEqual(25);
	});
});
