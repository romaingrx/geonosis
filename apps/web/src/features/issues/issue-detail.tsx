import type { Issue } from "@geonosis/logic/issues";
import { StatusChip } from "@geonosis/ui/components/status";
import { DetailHeader } from "@geonosis/ui/patterns/detail-layout";
import { MetaRow } from "@geonosis/ui/patterns/meta-row";
import { useLingui } from "@lingui/react/macro";
import { ISSUE_STATES } from "./issue-state";

export function IssueDetail({ issue }: { issue: Issue }) {
	const { i18n } = useLingui();
	const { label, stage } = ISSUE_STATES[issue.state];
	return (
		<DetailHeader
			title={issue.title}
			badges={<StatusChip stage={stage}>{i18n._(label)}</StatusChip>}
			meta={<MetaRow>{`#${issue.number}`}</MetaRow>}
		/>
	);
}
