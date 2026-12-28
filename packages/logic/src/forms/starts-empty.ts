import { z } from "zod";

/**
 * A required field that a form starts with no value, such as a record
 * reference before the user picks one. The input takes `null`, and the
 * output is the value of *schema*. Without *message*, the form error map
 * reads the issue of a `null` as "This field is required.".
 */
export function startsEmpty<T extends z.ZodType>(
	schema: T,
	message?: () => string,
) {
	return schema.nullable().transform((value, context): z.output<T> => {
		if (value === null) {
			context.addIssue({ code: "custom", message: message?.() });
			return z.NEVER;
		}
		return value;
	});
}
