import { zNewComment } from "@geonosis/api/zod";
import { z } from "zod";
import { startsEmpty } from "../forms";

export const commentTextSchema = z.object({
	text: startsEmpty(zNewComment.shape.text),
});
