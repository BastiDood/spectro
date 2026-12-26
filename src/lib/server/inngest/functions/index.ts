import { processChannelLockdown } from '#lib/server/channel/lockdown/index.ts';
import { processChannelSetup } from '#lib/server/channel/setup/index.ts';
import { processConfessionVerdict } from '#lib/server/confession/moderate/index.ts';
import { processConfessionResend } from '#lib/server/confession/resend/index.ts';
import { processConfessionSubmission } from '#lib/server/confession/submit/index.ts';

export const functions = [
	processConfessionSubmission,
	processConfessionResend,
	processChannelSetup,
	processChannelLockdown,
	processConfessionVerdict,
];
