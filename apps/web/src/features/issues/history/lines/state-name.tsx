import type { IssueState } from "@geonosis/logic/issues";
import { useLingui } from "@lingui/react/macro";
import { ISSUE_STATES } from "../../issue-state";

export function StateName({ state }: { state: IssueState }) {
	const { i18n } = useLingui();
	return <strong>{i18n._(ISSUE_STATES[state].label)}</strong>;
}
