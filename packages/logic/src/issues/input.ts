import type { Input } from "@geonosis/api/types";

/** The answers that a person can give with one tap. */
export function choicesOf(input: Input): ReadonlyArray<string> {
	switch (input.kind) {
		case "pick":
			return input.options;
		case "write":
			return input.suggestions;
	}
}
