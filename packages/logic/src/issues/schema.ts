import { zGetIssuePath, zIssueState } from "@geonosis/api/zod";
import { z } from "zod";

/** Reads an issue number from a URL. Each issue has one URL, so `01`, `1.0`
 *  and `1e0` are refused. */
export const issueNumberSchema = z
	.string()
	.regex(/^[1-9]\d*$/)
	.transform(Number)
	.pipe(zGetIssuePath.shape.number);

/** Every state, in the order that an issue goes through them. */
export const issueStates = zIssueState.options;
