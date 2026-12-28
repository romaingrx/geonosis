import { z } from "zod";

/** The maximum length that the generated schema of a text field sets.
 *  @throws Error when the schema sets none: the server lost the limit
 *  that the form shows. */
export function requiredMaxLength(field: z.ZodString, name: string): number {
	if (field.maxLength === null) {
		throw new Error(`The schema of ${name} must limit its length.`);
	}
	return field.maxLength;
}

/** The maximum count of items that the generated schema of a list field
 *  sets.
 *  @throws Error when the schema sets none: the server lost the limit
 *  that the form shows. */
export function requiredMaxItems(field: z.ZodArray, name: string): number {
	const { maxItems } = z.toJSONSchema(field);
	if (maxItems === undefined) {
		throw new Error(`The schema of ${name} must limit its items.`);
	}
	return maxItems;
}
