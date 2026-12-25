import { COMPONENT_FILE } from '#lib/server/models/discord/message/component/base.ts';
import type { UnfurledMediaItem } from '#lib/server/models/discord/message/component/unfurled-media/index.ts';

/**
 * Outbound interface for a file component.
 * A content component that displays an attached file.
 * Only available in messages with the IS_COMPONENTS_V2 flag.
 */
export interface MessageComponentFile {
	/** Component type identifier. */
	type: typeof COMPONENT_FILE;
	/** The file to display. */
	file: UnfurledMediaItem;
	/** Whether the file should be blurred out as a spoiler. */
	spoiler?: boolean;
}
