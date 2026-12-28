const LETTER = /[\p{L}\p{N}]/u;

/**
 * The two letters of a name: the first letter of its first two words, or
 * the first two letters of a one-word name. Signs, such as the "(" of
 * "(Group)" or the "'" of "O'Brien", do not count. A name with no letter
 * gives an empty string.
 */
export function personInitials(name: string): string {
	const words = name
		.split(/\s+/)
		.map((word) => Array.from(word).filter((char) => LETTER.test(char)))
		.filter((letters) => letters.length > 0);
	const [first, second] = words;
	if (first === undefined) return "";
	const letters =
		second === undefined ? first.slice(0, 2) : [first[0], second[0]];
	return letters.join("").toUpperCase();
}
