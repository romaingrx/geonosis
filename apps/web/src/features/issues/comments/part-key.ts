import type { CommentPart } from "@geonosis/logic/issues";
import { hashKey } from "@tanstack/react-query";

/** The same for two parts that say the same, in whatever order their fields came. */
export const partKey = (part: CommentPart) => hashKey([part]);
