export type UidAliases = Record<number, string[]>;

/** Another name of the player that the search found, when their shown name does not match it. */
export function findMatchedAlias(
	aliases: UidAliases,
	uid: number | undefined,
	username: string,
	query: string | null
): string | undefined {
	const wanted = query?.trim().toLowerCase();
	if (!wanted || !uid || username.toLowerCase().includes(wanted)) return undefined;
	return aliases[uid]?.find((alias) => alias.toLowerCase().includes(wanted));
}

/** Whether a link such as `#standings=Name` points at this player, by any of their names. */
export function isLinkedPlayer(
	aliases: UidAliases,
	{ uid, username }: { uid?: number; username: string },
	target: string | null
): boolean {
	if (!target) return false;
	return (
		username.toLowerCase() === target ||
		findMatchedAlias(aliases, uid, username, target) !== undefined
	);
}
