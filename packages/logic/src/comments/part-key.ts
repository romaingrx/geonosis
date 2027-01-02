import type { CommentPart } from "@geonosis/api/types";
import { hashKey } from "@tanstack/react-query";
import type { DocumentText, RunSource } from "./target";

/** The same for every version of a text, so that a comment stays when somebody
 *  edits the text. */
export const textKey = (source: RunSource | DocumentText) =>
	source.kind === "document"
		? hashKey([source.document, source.field])
		: hashKey([source]);

/** The same for two parts that say the same, in whatever order their fields came. */
export const partKey = (part: CommentPart) =>
	part.kind === "passage"
		? hashKey([textKey(part.source), part.quote])
		: hashKey([part]);
