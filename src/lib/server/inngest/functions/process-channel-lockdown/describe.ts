export function describeLockdown(isDisabled: boolean) {
	return isDisabled
		? 'Confessions have been temporarily disabled for this channel.'
		: 'This has not yet been set up for confessions.';
}
