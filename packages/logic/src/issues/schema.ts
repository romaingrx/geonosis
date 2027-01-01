import {
	zGetIssueCodeQuery,
	zGetIssuePath,
	zIssueState,
	zNewAnswer,
	zNewComment,
	zNewIssue,
} from "@geonosis/api/zod";
import { z } from "zod";
import { startsEmpty } from "../forms";
import { numberInUrl } from "../lib/number-in-url";

export const issueNumberSchema = numberInUrl(zGetIssuePath.shape.number);

export const decisionIdSchema = zGetIssueCodeQuery.shape.decision;

/** The number of the part that the page of the code shows. */
export const codeSearchSchema = z.object({
	part: z.int().min(1).optional().catch(undefined),
});

export const issueStates = zIssueState.options;

export const newIssueTitleSchema = z.object({
	title: startsEmpty(zNewIssue.shape.title),
});

export const answerReasonSchema = z.object({
	reason: startsEmpty(zNewAnswer.shape.reason.unwrap()),
});

export const commentTextSchema = z.object({
	text: startsEmpty(zNewComment.shape.text),
});
