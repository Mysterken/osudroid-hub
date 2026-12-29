/**
 * Width of a text in em, so that CSS alone can size a name to its box on the first paint.
 *
 * The advances are those of Noto Sans, the widest font of the site's stack in common use: with a
 * narrower one a name only gets slightly smaller than it had to.
 */

// Printable ASCII from space to `~`, in hundredths of an em
const BOLD =
	'26,28,48,65,57,90,75,27,34,34,54,57,29,32,28,42,57,57,57,57,57,57,57,57,57,57,28,29,57,57,57,48,90,69,67,62,73,56,55,72,77,39,33,66,56,94,81,79,62,79,66,55,60,76,65,97,67,63,58,33,42,33,57,41,37,60,63,52,63,60,39,63,65,30,30,62,30,98,65,63,63,63,45,50,43,65,57,86,58,57,49,39,55,39,57'
		.split(',')
		.map(Number);
const REGULAR =
	'26,27,41,65,57,83,73,23,30,30,55,57,27,32,27,37,57,57,57,57,57,57,57,57,57,57,27,27,57,57,57,43,90,64,65,61,73,56,52,73,74,34,27,62,52,91,76,78,61,78,62,55,58,73,60,93,59,57,57,33,37,33,57,44,28,56,62,48,62,56,34,62,62,26,26,53,26,94,62,61,62,62,41,48,36,62,51,79,53,51,47,38,55,38,57'
		.split(',')
		.map(Number);

/** Chinese, Japanese, Korean, full-width forms and emoji take about one em each. */
const WIDE =
	/[\u1100-\u115F\u2600-\u27BF\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]|\p{Extended_Pictographic}/u;

export function textEms(text: string, bold = false): number {
	const table = bold ? BOLD : REGULAR;
	let hundredths = 0;
	for (const char of text) {
		const code = char.codePointAt(0)!;
		if (code >= 32 && code < 127) hundredths += table[code - 32];
		else if (WIDE.test(char)) hundredths += 100;
		// Accented Latin, Greek, Cyrillic, half-width kana and the like
		else hundredths += bold ? 66 : 63;
	}
	return hundredths / 100;
}

/** `--ems` for the pieces of one line, with a little room to spare. */
export function fitStyle(...pieces: [text: string, bold?: boolean][]): string {
	const ems = pieces.reduce((sum, [text, bold]) => sum + textEms(text, bold), 0);
	return `--ems: ${Math.max(1, ems * 1.02).toFixed(2)}`;
}
