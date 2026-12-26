import { Buffer } from 'node:buffer';

import { getPublicKeyAsync, signAsync } from '@noble/ed25519';
import { describe, expect, test as base } from 'vitest';

import { Logger } from '#lib/server/telemetry/logger/index.ts';

import { verifyWebhookRequest } from './verify.ts';

const SECRET_KEY = new Uint8Array(32).fill(1);
const TIMESTAMP = '1760000000';
const BODY = '{"type":1}';

interface SignedRequestFixtures {
	publicKey: Uint8Array;
	signature: string;
	/** Each test gets its own headers, so that it can change them. */
	headers: Headers;
}

const test = base.extend<SignedRequestFixtures>({
	publicKey: [
		// eslint-disable-next-line no-empty-pattern -- Vitest requires a destructured first parameter.
		async ({}, use) => {
			await use(await getPublicKeyAsync(SECRET_KEY));
		},
		{ scope: 'file' },
	],
	signature: [
		// eslint-disable-next-line no-empty-pattern -- Vitest requires a destructured first parameter.
		async ({}, use) => {
			const signature = await signAsync(Buffer.from(TIMESTAMP + BODY), SECRET_KEY);

			await use(Buffer.from(signature).toString('hex'));
		},
		{ scope: 'file' },
	],
	async headers({ signature }, use) {
		await use(
			new Headers({
				'Content-Type': 'application/json',
				'X-Signature-Ed25519': signature,
				'X-Signature-Timestamp': TIMESTAMP,
			}),
		);
	},
});

describe(verifyWebhookRequest, () => {
	test('returns the signed payload and its time', async ({ publicKey, headers }) => {
		expect.assertions(1);

		await expect(verify(publicKey, createRequest(headers, BODY))).resolves.toStrictEqual({
			timestamp: new Date(1_760_000_000_000),
			payload: { type: 1 },
		});
	});

	test.for(['X-Signature-Ed25519', 'X-Signature-Timestamp', 'Content-Type'])(
		'rejects a request without `%s`',
		async (name, { publicKey, headers }) => {
			expect.assertions(1);
			headers.delete(name);

			await expect(verify(publicKey, createRequest(headers, BODY))).rejects.toMatchObject({
				status: 400,
			});
		},
	);

	test('rejects another content type', async ({ publicKey, headers }) => {
		expect.assertions(1);
		headers.set('Content-Type', 'text/plain');

		await expect(verify(publicKey, createRequest(headers, BODY))).rejects.toMatchObject({
			status: 400,
		});
	});

	test('rejects a body that Discord did not sign', async ({ publicKey, headers }) => {
		expect.assertions(1);

		await expect(verify(publicKey, createRequest(headers, '{"type":2}'))).rejects.toMatchObject(
			{ status: 401 },
		);
	});
});

async function verify(publicKey: Uint8Array, request: Request) {
	return await verifyWebhookRequest(
		{ logger: Logger.byName('test'), publicKey, webhook: 'interaction' },
		request,
	);
}

function createRequest(headers: Headers, body: string) {
	return new Request('https://spectro.example/webhook', {
		method: 'POST',
		headers,
		// A string body would add a `Content-Type` header.
		body: Buffer.from(body),
	});
}
