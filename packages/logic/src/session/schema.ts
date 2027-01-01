import { zSignInProblem } from "@geonosis/api/zod";
import { z } from "zod";

/** Any other origin. Only the way that a browser reads the text counts. */
const SITE = "http://geonosis.invalid";

/** A page of this app. A browser takes `/\evil.example` for another website. */
const isPage = (text: string) =>
	text.startsWith("/") && URL.parse(text, SITE)?.origin === SITE;

/** The search of the sign-in page. A wrong value counts as missing. */
export const signInSearchSchema = z.object({
	return_to: z.string().refine(isPage).optional().catch(undefined),
	problem: zSignInProblem.optional().catch(undefined),
});
