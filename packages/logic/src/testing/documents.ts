import type { Description } from "../issues";

export function makeDescription(
	fields: Partial<Description> = {},
): Description {
	return {
		document: "0198c0de-0000-7000-8000-000000000007",
		number: 1,
		text: "",
		...fields,
	};
}
