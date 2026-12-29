import type { ReactNode } from "react";

/** One option for each of `values` that no option of `options` holds. A
 *  stored value that the catalog no longer offers stays shown, so the member
 *  can see it and pick another. */
export function retiredOptions<T extends string>(
	values: readonly T[],
	options: ReadonlyArray<{ value: string | null }>,
	label: (value: T) => ReactNode,
): { value: T; label: ReactNode }[] {
	return values
		.filter((value) => !options.some((option) => option.value === value))
		.map((value) => ({ value, label: label(value) }));
}
