import { z } from "zod";

/** The search of the map page. A value that is no text counts as missing. */
export const mapSearchSchema = z.object({
	product: z.string().optional().catch(undefined),
	part: z.string().optional().catch(undefined),
});
