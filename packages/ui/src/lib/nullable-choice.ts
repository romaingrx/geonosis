/** A segmented control holds a string value, so `null` needs a stand-in. */
export const NULL_CHOICE = "__null_choice__";

export type NullableChoice<T extends string> = T | typeof NULL_CHOICE;

export function toChoice<T extends string>(value: T | null): NullableChoice<T> {
	return value ?? NULL_CHOICE;
}

export function fromChoice<T extends string>(
	choice: NullableChoice<T>,
): T | null {
	return choice === NULL_CHOICE ? null : choice;
}
