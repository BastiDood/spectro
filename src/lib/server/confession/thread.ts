export interface SerializedThread {
	/** The title that the author submitted. */
	title: string;
	/** The Discord thread, or `null` until Spectro creates it. */
	threadId: string | null;
}
