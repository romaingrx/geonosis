import type { Issue } from "@geonosis/logic/issues";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { StatusChip } from "@geonosis/ui/components/status";
import { DetailHeader } from "@geonosis/ui/patterns/detail-layout";
import { useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";
import { catalog } from "../../commands/catalog";
import { useDetailCommands } from "../../commands/use-detail-commands";
import { ISSUE_STATES } from "./issue-state";

const SCOPE = catalog.scope("issues.detail", {
	namespace: "issues.detail",
	context: "entityDetail",
});

export function IssueDetail({ issue }: { issue: Issue }) {
	const { i18n } = useLingui();
	const navigate = useNavigate();
	useDetailCommands(SCOPE, { back: () => void navigate({ to: "/issues" }) });
	const { label, stage } = ISSUE_STATES[issue.state];
	return (
		<DetailHeader
			title={<InlineMarkdown source={issue.title} />}
			badges={<StatusChip stage={stage}>{i18n._(label)}</StatusChip>}
		/>
	);
}
