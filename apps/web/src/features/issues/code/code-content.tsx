import type { Client } from "@geonosis/api/client";
import type { Decision, Issue, PartCode } from "@geonosis/logic/issues";
import { DiffBrowser, DiffLayoutControl } from "@geonosis/ui/components/diff";
import { useIsMobile } from "@geonosis/ui/hooks/use-mobile";
import { usePreferences } from "../../preferences/embeds";
import { CodeHeader } from "./code-header";
import { CodeNotices } from "./code-notices";
import { MergeAnswer } from "./merge-answer";
import { PartSteps } from "./part-steps";
import { SourceLink } from "./source-link";

interface CodeContentProps {
	client: Client;
	issue: Issue;
	decision: Decision["id"];
	parts: ReadonlyArray<PartCode>;
	/** The number of the part to show, from 1. */
	part: number;
}

export function CodeContent({
	client,
	issue,
	decision,
	parts,
	part,
}: CodeContentProps) {
	const isMobile = useIsMobile();
	const layout = usePreferences((state) => state.diffLayout);
	const setLayout = usePreferences((state) => state.setDiffLayout);
	const shown = parts[part - 1] ?? parts[0];
	return (
		<>
			<CodeHeader issue={issue.title} part={shown?.difference}>
				{isMobile ? null : (
					<>
						<DiffLayoutControl value={layout} onChange={setLayout} />
						<MergeAnswer
							key={decision}
							client={client}
							issue={issue.number}
							shown={decision}
						/>
					</>
				)}
			</CodeHeader>
			<CodeNotices
				client={client}
				issue={issue.number}
				shown={decision}
				parts={parts}
			/>
			{shown ? (
				<DiffBrowser
					key={shown.difference.head}
					files={shown.files}
					isWhole={shown.is_whole}
					source={<SourceLink difference={shown.difference} />}
					layout={layout}
				>
					<PartSteps parts={parts} current={shown} />
				</DiffBrowser>
			) : null}
			{isMobile ? (
				<div className="border-t px-4 py-3 empty:hidden">
					<MergeAnswer
						key={decision}
						client={client}
						issue={issue.number}
						shown={decision}
					/>
				</div>
			) : null}
		</>
	);
}
