import type { ConfessionVerdict } from '#lib/server/confession/verdict.ts';
import type { ConfessionRecord } from '#lib/server/inngest/functions/confession-record.ts';

interface MissingAttachmentRefusal {
	type: 'attachment-missing';
}

interface DisabledChannelRefusal {
	type: 'channel-disabled';
	disabledAt: Date;
}

interface AlreadyApprovedRefusal {
	type: 'already-approved';
	approvedAt: Date;
}

export type VerdictRefusal =
	| MissingAttachmentRefusal
	| DisabledChannelRefusal
	| AlreadyApprovedRefusal;

interface VerdictSubject extends Pick<ConfessionRecord, 'approvedAt'> {
	channel: Pick<ConfessionRecord['channel'], 'disabledAt'>;
	isAttachmentMissing: boolean;
}

/** Decides why a verdict cannot apply, or returns `null` if it can. */
export function findVerdictRefusal(
	{ approvedAt, channel: { disabledAt }, isAttachmentMissing }: VerdictSubject,
	verdict: ConfessionVerdict,
	decidedAt: Date,
): VerdictRefusal | null {
	// Moderators can still delete a confession that lost its attachment.
	if (isAttachmentMissing && verdict === 'approve') return { type: 'attachment-missing' };
	if (disabledAt !== null && disabledAt <= decidedAt) {
		return { type: 'channel-disabled', disabledAt };
	}

	return approvedAt === null ? null : { type: 'already-approved', approvedAt };
}
