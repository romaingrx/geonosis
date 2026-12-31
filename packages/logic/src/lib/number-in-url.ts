import { z } from "zod";

/** Reads a number from a URL. Each record has one URL, so `01`, `1.0` and
 *  `1e0` are refused. */
export const numberInUrl = (number: z.ZodInt) =>
	z
		.string()
		.regex(/^[1-9]\d*$/)
		.transform(Number)
		.pipe(number);
