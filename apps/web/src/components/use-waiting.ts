import {
	goalOf,
	type OpenDecision,
	openDecisionsQueryOptions,
} from "@geonosis/logic/issues";
import { useQuery } from "@tanstack/react-query";
import { useApiClient } from "../use-api-client";

const NONE: ReadonlyArray<OpenDecision> = [];

/** What waits for the person, nothing until it is loaded. The page also shows a
 *  `WaitingError`. */
export function useWaiting() {
	const { data } = useQuery(openDecisionsQueryOptions(useApiClient()));
	const questions = data?.items ?? NONE;
	return {
		ofGoal: (goal: number) => questions.filter((one) => goalOf(one) === goal),
		ofIssue: (issue: number) =>
			questions.filter((one) => one.issue.number === issue),
	};
}
