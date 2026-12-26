/** The mask whose only set bit is at `position`. */
export function bit(position: bigint) {
	return 1n << position;
}

export function hasAllFlags(flags: bigint, mask: bigint) {
	return (flags & mask) === mask;
}

export function combineMasks(...masks: bigint[]) {
	let combined = 0n;
	for (const mask of masks) combined |= mask;

	return combined;
}

export function combineFlags(...flags: number[]) {
	let combined = 0;
	for (const flag of flags) combined |= flag;

	return combined;
}
