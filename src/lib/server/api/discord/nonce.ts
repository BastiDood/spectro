import { Buffer } from 'node:buffer';

/** Discord rejects longer nonces. */
const MAX_NONCE_LENGTH = 25;
const encoder = new TextEncoder();

/** Derives the same nonce for every retry so that Discord can drop duplicate messages. */
export async function createDiscordNonce(seed: string) {
	const digest = await crypto.subtle.digest('SHA-256', encoder.encode(seed));
	return Buffer.from(digest).toString('base64url').slice(0, MAX_NONCE_LENGTH);
}
