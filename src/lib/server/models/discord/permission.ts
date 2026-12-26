import { bit } from '#lib/bits.ts';

/** Allows viewing the channel. */
export const VIEW_CHANNEL = bit(10n);

/** Allows management and editing of channels. */
export const MANAGE_CHANNELS = bit(4n);

/** Allows for sending messages in a channel and creating threads in a forum (does not allow sending messages in threads) */
export const SEND_MESSAGES = bit(11n);

/** Allows for deletion of other users messages. */
export const MANAGE_MESSAGES = bit(13n);

/** Allows for users to send attachments with their messages. */
export const ATTACH_FILES = bit(15n);

/** Allows for deleting and archiving threads, and viewing all private threads. */
export const MANAGE_THREADS = bit(34n);

/** Allows for creating public and announcement threads. */
export const CREATE_PUBLIC_THREADS = bit(35n);

/** Allows for sending messages in threads. */
export const SEND_MESSAGES_IN_THREADS = bit(38n);
