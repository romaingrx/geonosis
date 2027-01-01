import { notFound } from "@tanstack/react-router";

interface NumberSchema {
	safeParse: (
		text: string,
	) => { success: true; data: number } | { success: false };
}

/** The parameters of a page that shows numbered records, such as the number of
 *  a goal and of one of its versions. */
export function numberParams<Name extends string>(
	schemas: Readonly<Record<Name, NumberSchema>>,
) {
	// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- `Object.keys` types the keys as plain strings.
	const names = Object.keys(schemas) as Name[];
	const each = <From, To>(
		params: Record<Name, From>,
		convert: (value: From, name: Name) => To,
	) =>
		// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the entries have exactly these names.
		Object.fromEntries(
			names.map((name) => [name, convert(params[name], name)]),
		) as Record<Name, To>;
	return {
		parse: (params: Record<Name, string>) =>
			each(params, (text, name) => {
				const parsed = schemas[name].safeParse(text);
				if (!parsed.success) throw notFound();
				return parsed.data;
			}),
		stringify: (params: Record<Name, number>) => each(params, String),
	};
}
