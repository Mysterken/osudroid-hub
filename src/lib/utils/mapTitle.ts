export interface MapTitle {
	title: string;
	artist?: string;
	/** Name of the difficulty, without its brackets. */
	difficulty?: string;
}

/** Splits "Artist - Title [Difficulty]", as the sheets write a map; either part may be missing. */
export function parseMapTitle(text: string): MapTitle {
	const full = text.trim();
	// The last pair of brackets, which may hold others: titles can have brackets of their own
	const bracketed = /^(.*\S)\s*\[((?:[^[\]]|\[[^[\]]*\])+)\]$/.exec(full);
	const song = bracketed?.[1] ?? full;
	const dash = song.indexOf(' - ');
	return {
		title: dash > 0 ? song.slice(dash + 3).trim() : song,
		artist: dash > 0 ? song.slice(0, dash).trim() : undefined,
		difficulty: bracketed?.[2].trim() || undefined
	};
}
