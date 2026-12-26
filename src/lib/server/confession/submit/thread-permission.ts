import { hasAllFlags } from '#lib/bits.ts';
import {
	CREATE_PUBLIC_THREADS,
	SEND_MESSAGES,
	SEND_MESSAGES_IN_THREADS,
} from '#lib/server/models/discord/permission.ts';

export function findThreadRefusal(permissions: bigint, mode: 'new-thread' | 'new-thread-reply') {
	if (mode === 'new-thread-reply' && !hasAllFlags(permissions, SEND_MESSAGES)) {
		return 'You do not have permission to send anonymous replies in this channel.';
	}

	if (!hasAllFlags(permissions, CREATE_PUBLIC_THREADS)) {
		return 'You do not have permission to create public threads in this channel.';
	}

	return hasAllFlags(permissions, SEND_MESSAGES_IN_THREADS)
		? null
		: 'You do not have permission to send messages in threads.';
}
