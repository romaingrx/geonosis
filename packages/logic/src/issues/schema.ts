import {
	zGetIssueCodeQuery,
	zGetIssuePath,
	zGetRunAtifPath,
	zIssueState,
	zNewAnswer,
	zNewIssue,
} from "@geonosis/api/zod";
import { z } from "zod";
import { startsEmpty } from "../forms";
import { numberInUrl } from "../lib/number-in-url";

export const issueNumberSchema = numberInUrl(zGetIssuePath.shape.number);

/** The search of the page of an issue: the run whose conversation is open. */
export const issueSearchSchema = z.object({
	run: zGetRunAtifPath.shape.id.optional().catch(undefined),
});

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

export const ownWordsSchema = z.object({
	words: startsEmpty(zNewAnswer.shape.option),
});
