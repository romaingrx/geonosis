import { useState } from "react";

/**
 * One of a fixed set of values, which this browser remembers. The first value
 * is the default. A browser that blocks its storage forgets the choice.
 */
export function useStoredChoice<T extends string>(
	key: string,
	choices: readonly [T, ...T[]],
): [T, (choice: T) => void] {
	const [chosen, setChosen] = useState(() => {
		const stored = read(key);
		return choices.find((choice) => choice === stored) ?? choices[0];
	});
	const choose = (choice: T) => {
		setChosen(choice);
		write(key, choice);
	};
	return [chosen, choose];
}

function read(key: string): string | null {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}

function write(key: string, value: string) {
	try {
		localStorage.setItem(key, value);
	} catch {
		// The choice then only lasts as long as the page.
	}
}
