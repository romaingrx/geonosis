import { notFound } from "@tanstack/react-router";
import { z } from "zod";

/** The parameters of a page that shows numbered records, such as the number of
 *  a goal and of one of its versions. */
export function numberParams<
	Shape extends Readonly<Record<string, z.ZodType<number, string>>>,
>(shape: Shape) {
	const schema = z.object(shape);
	return {
		parse: (params: z.input<typeof schema>) => {
			const parsed = schema.safeParse(params);
			if (!parsed.success) throw notFound();
			return parsed.data;
		},
	};
}
