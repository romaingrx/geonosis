import type { CommentPart, PassageSource } from "@geonosis/api/types";
import { hashKey } from "@tanstack/react-query";

/** The same for two parts that say the same, in whatever order their fields came. */
export const partKey = (part: CommentPart) => hashKey([part]);

/** The same for every version of a text, so that a comment stays when somebody
 *  edits the text. */
export const textKey = (source: PassageSource) =>
	source.kind === "document"
		? hashKey([source.document, source.field])
		: hashKey([source]);
