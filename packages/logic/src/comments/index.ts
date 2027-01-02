export type {
	Comment,
	CommentPart,
	CommentReply,
	PassageSource,
} from "@geonosis/api/types";
export { commentKeys } from "./keys";
export {
	replyKey,
	writeKey,
	replyToCommentMutation,
	settleCommentMutation,
	writeCommentMutation,
} from "./mutations";
export { partKey, textKey } from "./part-key";
export { documentCommentsQueryOptions } from "./queries";
export { commentTextSchema } from "./schema";
export type {
	CommentTarget,
	DocumentSource,
	DocumentText,
	RunSource,
} from "./target";
