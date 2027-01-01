import {
	zGetIssuePath,
	zIssueState,
	zNewAnswer,
	zNewIssue,
} from "@geonosis/api/zod";
import { z } from "zod";
import { startsEmpty } from "../forms";
import { numberInUrl } from "../lib/number-in-url";

export const issueNumberSchema = numberInUrl(zGetIssuePath.shape.number);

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
