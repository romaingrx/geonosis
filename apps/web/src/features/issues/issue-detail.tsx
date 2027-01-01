import type { Issue } from "@geonosis/logic/issues";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { DetailHeader } from "@geonosis/ui/patterns/detail-layout";
import { useNavigate } from "@tanstack/react-router";
import { catalog } from "../../commands/catalog";
import { useDetailCommands } from "../../commands/use-detail-commands";

const SCOPE = catalog.scope("issues.detail", {
	namespace: "issues.detail",
	context: "entityDetail",
});

export function IssueDetail({ issue }: { issue: Issue }) {
	const navigate = useNavigate();
	useDetailCommands(SCOPE, { back: () => void navigate({ to: "/issues" }) });
	return <DetailHeader title={<InlineMarkdown source={issue.title} />} />;
}
